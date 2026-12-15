/**
 * @file 视频脚本 bot 校验服务
 * @description 脚本初审和生成前审核仅对当前轮次生效。生成前核对分镜资源、图片证据和实际配图编号并记录版本，初审可按配置自动修订。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { In, Repository } from 'typeorm'
import {
  BotReviewStatus,
  SCORECARD_DIMENSIONS,
  type Scorecard,
  ScorecardSubject,
  VideoGenerationStage,
  VideoGenerationStatus,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import type { Env } from '@configs/env.config'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { REVIEWER_PORT, type ReviewerPort } from '@integrations/reviewer/reviewer.port'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { assertShotResources } from '../clips/shot-resources'
import { ReferenceImageService } from '../references/reference-image.service'
import { VideoReviewAssetsService } from './video-review-assets.service'
import { productionHash } from './production-review'
import type { ScriptEditPatch } from './script-normalize'
import { VideoEvent, type VideoScriptSettledEvent } from '../video.events'
import {
  isReviewInFlight,
  REVIEW_JOB_OPTIONS,
  type ScriptReviewJobData,
  scriptReviewJobId,
  type VideoReviewJobResult,
} from '../review/video-review.jobs'
import {
  buildAutoRevisionNote,
  type ScriptAutoRevisePolicy,
  shouldAutoReviseScript,
} from './script-auto-revise'
import { reviewStoryboard } from './storyboard-review'
import { buildScriptReviewGuidance } from './script-review-material'
import {
  LIVE_JOB_STATES,
  STUDIO_STEP,
  type StudioJobData,
  studioJobId,
  toErrorMessage,
} from './video-studio.jobs'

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
  private readonly autoRevisePolicy: ScriptAutoRevisePolicy

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectQueue(QueueName.VIDEO_REVIEW)
    private readonly reviewQueue: Queue<ScriptReviewJobData>,
    @Inject(REVIEWER_PORT) private readonly reviewer: ReviewerPort,
    config: ConfigService<Env, true>,
    @InjectQueue(QueueName.VIDEO_STUDIO)
    private readonly studioQueue: Queue<StudioJobData>,
    private readonly events: EventEmitter2,
    private readonly referenceImages: ReferenceImageService,
    private readonly reviewAssets: VideoReviewAssetsService,
  ) {
    this.reviewTimeoutMs = config.get('RAKAZO_REVIEW_TIMEOUT_MS', { infer: true })
    this.autoRevisePolicy = {
      enabled: config.get('VIDEO_SCRIPT_AUTO_REVISE_ENABLED', { infer: true }),
      minScore: config.get('VIDEO_SCRIPT_AUTO_REVISE_MIN_SCORE', { infer: true }),
      maxRounds: config.get('VIDEO_SCRIPT_AUTO_REVISE_MAX_ROUNDS', { infer: true }),
    }
  }

  /** 提交一次新的校验并返回新的校验次数；旧的评分表随之清空 */
  async submit(current: VideoGenerationEntity, draft?: ProductionDraft): Promise<number> {
    const generationId = current.id
    if (!current.script) throw BusinessException.invalidState('请先生成脚本')
    const reviewAttempt = current.scriptReviewAttempt + 1
    const now = new Date()
    const result = await this.generationRepository.update(
      {
        id: generationId,
        attempt: current.attempt,
        status: current.status,
        ...(draft && { productViewRound: current.productViewRound }),
        scriptReviewAttempt: current.scriptReviewAttempt,
      },
      {
        ...(draft && { ...draft, attempt: current.attempt + 1 }),
        scriptReviewStatus: BotReviewStatus.PENDING,
        scriptReviewAttempt: reviewAttempt,
        scriptReviewScorecard: null,
        scriptReviewError: null,
        scriptReviewUpdatedAt: now,
        scriptReviewStartedAt: now,
      },
    )
    if (!result.affected) {
      if (draft) throw BusinessException.invalidState('草稿已更新，请刷新后重新审核')
      throw BusinessException.invalidState('脚本校验已被其他请求提交，请刷新后重试')
    }

    const jobId = scriptReviewJobId(generationId, reviewAttempt)
    try {
      await this.reviewQueue.add(
        JobName.STUDIO_SCRIPT_REVIEW,
        workspaceJob({ generationId, reviewAttempt, ...(draft && { production: true }) }),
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
    this.logger.log({ msg: '已提交脚本校验', generationId, reviewAttempt, jobId })
    return reviewAttempt
  }

  /** 自动初审下发失败时保留已有脚本并通知首页，用户可以手动重试。 */
  async submitQuietly(generationId: string, expectedAttempt: number): Promise<void> {
    try {
      const current = await this.generationRepository.findOne({ where: { id: generationId } })
      if (
        !current ||
        current.attempt !== expectedAttempt ||
        current.status !== VideoGenerationStatus.SCRIPTED
      )
        return
      if (current.script && current.scriptReviewStatus) return
      await this.submit(current)
    } catch (error) {
      this.logger.warn({
        msg: '提交脚本校验失败',
        generationId,
        reason: toErrorMessage(error),
      })
      this.emitSettled(generationId, null)
    }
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
    const assets = data.production ? await this.referenceImages.loadForRender(generation) : null
    if (assets) assertShotResources(generation.shots, assets.referenceIds)
    // 重试期间可能替换了参考图，视觉分析和审核都只能复用同一版素材的结果。
    const hash = assets && productionHash(generation, assets)
    const reviewKey = hash ? `${jobId}-${hash.slice(0, 32)}` : jobId
    const material = {
      ...(assets && {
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
      }),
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
    }
    const { scorecard, durationMs } = await reviewStoryboard(this.reviewer, material, {
      idempotencyKey: reviewKey,
      subject: ScorecardSubject.VIDEO_SCRIPT,
      guidance: buildScriptReviewGuidance({
        trade: generation.tradeOptions,
        captionsEnabled: generation.captionsEnabled,
      }),
      dimensions: SCORECARD_DIMENSIONS[ScorecardSubject.VIDEO_SCRIPT],
      timeoutMs: this.reviewTimeoutMs,
    })
    const update = await this.generationRepository.update(
      {
        id: generationId,
        scriptReviewAttempt: reviewAttempt,
        scriptReviewStatus: BotReviewStatus.RUNNING,
      },
      {
        scriptReviewStatus: BotReviewStatus.COMPLETED,
        scriptReviewScorecard: hash ? { ...scorecard, productionHash: hash } : scorecard,
        scriptReviewError: null,
        scriptReviewUpdatedAt: new Date(),
      },
    )
    this.logger.log({
      msg: '脚本校验完成',
      generationId,
      reviewAttempt,
      verdict: scorecard.verdict,
      score: scorecard.score,
      durationMs,
      applied: Boolean(update.affected),
    })
    if (
      !data.production &&
      update.affected &&
      !(await this.triggerAutoReviseIfNeeded(generationId, scorecard, reviewAttempt))
    ) {
      this.emitSettled(generationId, null)
    }
    return { id: generationId, skipped: false }
  }

  /**
   * 校验未达标且任务仍处于 scripted、未超轮次上限时，自动投递一轮带修订意见的脚本生成任务。
   * 返回 true 表示脚本没有落定（已进入下一轮修订、下发失败已发布失败事件，或任务已被其他请求改变）。
   */
  private async triggerAutoReviseIfNeeded(
    generationId: string,
    scorecard: Scorecard,
    reviewAttempt: number,
  ): Promise<boolean> {
    const current = await this.generationRepository.findOne({ where: { id: generationId } })
    if (
      current?.status !== VideoGenerationStatus.SCRIPTED ||
      current.scriptReviewAttempt !== reviewAttempt
    )
      return true
    if (!shouldAutoReviseScript(scorecard, current.autoRevisionCount, this.autoRevisePolicy)) {
      return false
    }

    const nextAttempt = current.attempt + 1
    const nextRound = current.autoRevisionCount + 1
    const update = await this.generationRepository.update(
      {
        id: generationId,
        status: VideoGenerationStatus.SCRIPTED,
        attempt: current.attempt,
        autoRevisionCount: current.autoRevisionCount,
        scriptReviewAttempt: reviewAttempt,
      },
      {
        status: VideoGenerationStatus.SCRIPTING,
        attempt: nextAttempt,
        autoRevisionCount: nextRound,
        error: null,
        failedStage: null,
      },
    )
    if (!update.affected) return true

    const revisionNote = buildAutoRevisionNote(scorecard)
    const jobId = studioJobId(generationId, STUDIO_STEP.SCRIPT, nextAttempt)
    try {
      await this.studioQueue.add(
        JobName.STUDIO_SCRIPT,
        workspaceJob({ generationId, attempt: nextAttempt, revisionNote }),
        { ...DEFAULT_JOB_OPTIONS, attempts: 1, jobId },
      )
      this.logger.log({
        msg: 'bot 校验触发脚本自动修订',
        generationId,
        score: scorecard.score,
        verdict: scorecard.verdict,
        autoRevisionCount: nextRound,
        attempt: nextAttempt,
        jobId,
      })
    } catch (error) {
      const reason = toErrorMessage(error, '自动修订下发任务失败：')
      await this.generationRepository.update(
        { id: generationId, attempt: nextAttempt, status: VideoGenerationStatus.SCRIPTING },
        {
          status: VideoGenerationStatus.FAILED,
          failedStage: VideoGenerationStage.SCRIPT,
          error: reason,
        },
      )
      this.logger.warn({ msg: '脚本自动修订下发失败', generationId, attempt: nextAttempt, reason })
      this.emitSettled(generationId, reason)
    }
    return true
  }

  /** 只在重试耗尽后调用；已被新提交取代的校验不受影响。初审失败仍通知脚本落定，生成前审核失败则需要重试 */
  async markFailed(data: ScriptReviewJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '脚本校验失败', ...data, reason: message })
    const update = await this.generationRepository.update(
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
    if (update.affected && !data.production) this.emitSettled(data.generationId, null)
  }

  private emitSettled(generationId: string, error: string | null): void {
    const event: VideoScriptSettledEvent = { generationId, error }
    this.events.emit(VideoEvent.SCRIPT_SETTLED, event)
  }
}
