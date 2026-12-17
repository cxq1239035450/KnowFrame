/**
 * @file 视频生成前审核服务
 * @description 生成前审核：保存草稿后提交 bot 校验，核对分镜资源、图片证据和实际配图编号（附写脚本时使用的企业画像，画像读取失败时不附；审核要求附写脚本时遵守的审核经验），总分与结论由服务端按维度分与问题严重度计算；记录审核版本（productionHash）与用于说明失效原因的内容摘要（productionBasis），仅对当前轮次生效、只供用户决策，不自动改稿。脚本写好后不再自动审核；停用前已排队的脚本初审任务执行时只清空审核状态。审核完成时间与评分规则版本由服务端写入评分表；审核结果成功回写后按草稿版本反馈给脚本调用，并检查是否达到审核经验自动整理的阈值。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { In, Repository } from 'typeorm'
import {
  AgentFeedbackKind,
  AgentOperation,
  BotReviewStatus,
  type EnterpriseProfileContent,
  SCORECARD_DIMENSIONS,
  SCRIPT_REVIEW_RUBRIC_VERSION,
  ScorecardSubject,
  VideoDraftSource,
} from '@knowframe/shared'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { workspaceJob } from '@common/workspace/workspace-job'
import type { Env } from '@configs/env.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { REVIEWER_PORT, type ReviewerPort } from '@integrations/reviewer/reviewer.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { assertShotResources } from '../clips/shot-resources'
import { ReferenceImageService } from '../references/reference-image.service'
import { VideoReviewLessonService } from '../review-lessons/video-review-lesson.service'
import { VideoReviewAssetsService } from './video-review-assets.service'
import { productionBasisOf, productionHash } from './production-review'
import type { ScriptEditPatch } from './script-normalize'
import { draftRevisionBump } from './video-draft'
import { VideoDraftHistoryService } from './video-draft-history.service'
import {
  isReviewInFlight,
  REVIEW_JOB_OPTIONS,
  type ScriptReviewJobData,
  scriptReviewJobId,
  type VideoReviewJobResult,
} from '../review/video-review.jobs'
import { reviewStoryboard } from './storyboard-review'
import { buildScriptReviewGuidance } from './script-review-material'
import { scoreScriptReview } from './script-review-verdict'
import { LIVE_JOB_STATES, toErrorMessage } from './video-studio.jobs'

const ACTIVE_REVIEWS = [BotReviewStatus.PENDING, BotReviewStatus.RUNNING]

type ProductionDraft = ScriptEditPatch &
  Partial<
    Pick<
      VideoGenerationEntity,
      | 'clipAudio'
      | 'captionsEnabled'
      | 'clipSplitMode'
      | 'clipGuideMode'
      | 'clipResolution'
      | 'clipModel'
      | 'edit'
      | 'status'
      | 'failedStage'
      | 'error'
    >
  >

@Injectable()
export class VideoScriptReviewService {
  private readonly logger = new Logger(VideoScriptReviewService.name)
  private readonly reviewTimeoutMs: number

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectQueue(QueueName.VIDEO_REVIEW)
    private readonly reviewQueue: Queue<ScriptReviewJobData>,
    @Inject(REVIEWER_PORT) private readonly reviewer: ReviewerPort,
    config: ConfigService<Env, true>,
    private readonly referenceImages: ReferenceImageService,
    private readonly reviewAssets: VideoReviewAssetsService,
    private readonly history: VideoDraftHistoryService,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
    private readonly reviewLessons: VideoReviewLessonService,
    @Optional() private readonly trace?: AgentTraceService,
  ) {
    this.reviewTimeoutMs = config.get('RAKAZO_REVIEW_TIMEOUT_MS', { infer: true })
  }

  /** 保存草稿并提交一次新的生成前审核，返回新的校验次数；旧的评分表随之清空 */
  async submit(current: VideoGenerationEntity, draft: ProductionDraft): Promise<number> {
    const generationId = current.id
    if (!current.script) throw BusinessException.invalidState('请先生成脚本')
    const reviewAttempt = current.scriptReviewAttempt + 1
    const now = new Date()
    const bump = draftRevisionBump(current, draft)
    const result = await this.generationRepository.update(
      {
        id: generationId,
        attempt: current.attempt,
        status: current.status,
        productViewRound: current.productViewRound,
        draftRevision: current.draftRevision,
        scriptReviewAttempt: current.scriptReviewAttempt,
      },
      {
        ...draft,
        ...bump,
        attempt: current.attempt + 1,
        scriptReviewStatus: BotReviewStatus.PENDING,
        scriptReviewAttempt: reviewAttempt,
        scriptReviewScorecard: null,
        scriptReviewError: null,
        scriptReviewUpdatedAt: now,
        scriptReviewStartedAt: now,
      },
    )
    if (!result.affected) throw BusinessException.invalidState('草稿已更新，请刷新后重新审核')
    if (bump.draftRevision) await this.history.record(generationId, VideoDraftSource.REVIEW)

    const jobId = scriptReviewJobId(generationId, reviewAttempt)
    try {
      await this.reviewQueue.add(
        JobName.STUDIO_SCRIPT_REVIEW,
        workspaceJob({ generationId, reviewAttempt, production: true }),
        { ...REVIEW_JOB_OPTIONS, jobId },
      )
    } catch (error) {
      await this.generationRepository.update(
        {
          id: generationId,
          scriptReviewAttempt: reviewAttempt,
          scriptReviewStatus: BotReviewStatus.PENDING,
        },
        {
          scriptReviewStatus: BotReviewStatus.FAILED,
          scriptReviewError: toErrorMessage(error, '下发校验任务失败：'),
          scriptReviewUpdatedAt: new Date(),
        },
      )
      throw error
    }
    this.logger.log({ msg: '已提交生成前审核', generationId, reviewAttempt, jobId })
    return reviewAttempt
  }

  async isRunning(generation: VideoGenerationEntity): Promise<boolean> {
    if (!isReviewInFlight(generation.scriptReviewStatus)) return false
    const state = await this.reviewQueue.getJobState(
      scriptReviewJobId(generation.id, generation.scriptReviewAttempt),
    )
    return LIVE_JOB_STATES.has(state)
  }

  async run(data: ScriptReviewJobData, jobId: string): Promise<VideoReviewJobResult> {
    const { generationId, reviewAttempt } = data
    const generation = await this.generationRepository.findOne({ where: { id: generationId } })
    if (
      !generation?.script ||
      generation.scriptReviewAttempt !== reviewAttempt ||
      !isReviewInFlight(generation.scriptReviewStatus)
    ) {
      this.logger.warn({
        msg: '跳过过期的脚本校验任务',
        generationId,
        reviewAttempt,
        currentReviewAttempt: generation?.scriptReviewAttempt,
        currentReviewStatus: generation?.scriptReviewStatus,
      })
      return { id: generationId, skipped: true }
    }

    const started = await this.generationRepository.update(
      {
        id: generationId,
        scriptReviewAttempt: reviewAttempt,
        scriptReviewStatus: In(ACTIVE_REVIEWS),
      },
      { scriptReviewStatus: BotReviewStatus.RUNNING, scriptReviewUpdatedAt: new Date() },
    )
    if (!started.affected) return { id: generationId, skipped: true }
    if (!data.production) return this.discardLegacy(data)
    const revision = generation.draftRevision
    const assets = await this.referenceImages.loadForRender(generation)
    assertShotResources(generation.shots, assets.referenceIds)
    // 重试期间可能替换了参考图，视觉分析和审核都只能复用同一版素材的结果。
    const hash = productionHash(generation, assets)
    const reviewKey = `${jobId}-${hash.slice(0, 32)}`
    const material = {
      assetEvidence: await this.reviewAssets.describe(
        generation,
        assets,
        reviewKey,
        await this.referenceImages.loadNotes(generation.id),
      ),
      referenceIds: assets.referenceIds,
      hasFirstFrame: !!assets.firstFrame,
      hasSheet: !generation.productViewsConfirmedIds?.skipped,
      guideMode: generation.clipGuideMode,
      splitMode: generation.clipSplitMode,
      clipAudio: generation.clipAudio,
      inputText: generation.inputText,
      hasImage: Boolean(generation.imageKey),
      imageDescription: generation.imageDescription,
      durationSec: generation.durationSec,
      aspectRatio: generation.aspectRatio,
      placement: generation.placement,
      market: generation.market,
      outputLanguage: generation.outputLanguage,
      contentStyle: generation.contentStyle,
      visualStyle: generation.visualStyle,
      citations: generation.citations,
      personaCitation: generation.personaCitation,
      trendCitation: generation.trendCitation,
      title: generation.title,
      script: generation.script,
      shots: generation.shots,
      videoPrompt: generation.videoPrompt,
      negativePrompt: generation.negativePrompt,
      publishCopy: generation.publishCopy,
      hashtags: generation.hashtags,
      creativeBasis: generation.creativeBasis,
      captionsEnabled: generation.captionsEnabled ?? true,
      trade: generation.tradeOptions ?? null,
      enterpriseProfile: await this.loadEnterpriseProfile(generation),
    }
    const { scorecard: botScorecard, durationMs } = await reviewStoryboard(
      this.reviewer,
      material,
      {
        idempotencyKey: reviewKey,
        subject: ScorecardSubject.VIDEO_SCRIPT,
        guidance: buildScriptReviewGuidance({
          trade: generation.tradeOptions,
          captionsEnabled: generation.captionsEnabled,
          reviewLessons: generation.reviewLessons,
        }),
        dimensions: SCORECARD_DIMENSIONS[ScorecardSubject.VIDEO_SCRIPT],
        timeoutMs: this.reviewTimeoutMs,
      },
    )
    const completedAt = new Date()
    // 建议处理标记与审核经验统计都按审核完成时间区分轮次，不能依赖 bot 自报的时间
    const scorecard = {
      ...scoreScriptReview(botScorecard),
      reviewedAt: completedAt.toISOString(),
      rubricVersion: SCRIPT_REVIEW_RUBRIC_VERSION,
    }
    const update = await this.generationRepository.update(
      {
        id: generationId,
        scriptReviewAttempt: reviewAttempt,
        scriptReviewStatus: BotReviewStatus.RUNNING,
      },
      {
        scriptReviewStatus: BotReviewStatus.COMPLETED,
        scriptReviewScorecard: {
          ...scorecard,
          productionHash: hash,
          productionBasis: productionBasisOf(generation, assets),
        },
        scriptReviewError: null,
        scriptReviewUpdatedAt: completedAt,
      },
    )
    if (update.affected) {
      await this.trace?.feedback(
        { operation: AgentOperation.DRAFT_VIDEO_SCRIPT, subjectId: generationId, revision },
        {
          kind: AgentFeedbackKind.REVIEW,
          eventKey: `review-${reviewAttempt}`,
          revision,
          score: scorecard.score,
          fingerprint: hash,
          metrics: { issues: scorecard.issues.length, reviewAttempt },
        },
      )
      await this.reviewLessons.triggerIfDue()
    }
    this.logger.log({
      msg: '生成前审核完成',
      generationId,
      reviewAttempt,
      verdict: scorecard.verdict,
      score: scorecard.score,
      durationMs,
      applied: Boolean(update.affected),
    })
    return { id: generationId, skipped: false }
  }

  /** 与写脚本时同一份企业画像；读不到时审核照常进行，只是少了这份事实来源 */
  private async loadEnterpriseProfile(
    generation: VideoGenerationEntity,
  ): Promise<EnterpriseProfileContent | null> {
    if (!generation.tradeOptions && !generation.enterpriseProfileId) return null
    try {
      return await this.enterpriseProfiles.resolveContentOrNull(
        generation.enterpriseProfileId ?? null,
      )
    } catch (error) {
      this.logger.warn({
        msg: '生成前审核读取企业画像失败，本次不附画像',
        generationId: generation.id,
        reason: toErrorMessage(error),
      })
      return null
    }
  }

  /** 停用脚本初审前已排队的初审任务：不再执行，把审核状态还原为未提交 */
  private async discardLegacy(data: ScriptReviewJobData): Promise<VideoReviewJobResult> {
    await this.generationRepository.update(
      {
        id: data.generationId,
        scriptReviewAttempt: data.reviewAttempt,
        scriptReviewStatus: BotReviewStatus.RUNNING,
      },
      {
        scriptReviewStatus: null,
        scriptReviewScorecard: null,
        scriptReviewError: null,
        scriptReviewStartedAt: null,
        scriptReviewUpdatedAt: new Date(),
      },
    )
    this.logger.log({ msg: '跳过已停用的脚本初审任务', ...data })
    return { id: data.generationId, skipped: true }
  }

  /** 只在重试耗尽后调用；已被新提交取代的校验不受影响，失败后由用户重新提交审核 */
  async markFailed(data: ScriptReviewJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '生成前审核失败', ...data, reason: message })
    await this.generationRepository.update(
      {
        id: data.generationId,
        scriptReviewAttempt: data.reviewAttempt,
        scriptReviewStatus: In(ACTIVE_REVIEWS),
      },
      {
        scriptReviewStatus: BotReviewStatus.FAILED,
        scriptReviewError: message,
        scriptReviewUpdatedAt: new Date(),
      },
    )
  }
}
