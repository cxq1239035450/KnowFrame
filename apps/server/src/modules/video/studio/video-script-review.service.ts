/**
 * @file 视频脚本 bot 校验服务
 * @description 提交与执行生成任务当前脚本的 bot 校验：提交时用带 scriptReviewAttempt 的条件更新把校验置为 pending 并令次数 + 1，提交成功后再按确定性 jobId 投递 video-review 队列；执行时只处理次数与任务数据一致的校验，组织校验材料交给 bot 生成评分表并条件回写；若开启自动修订且校验未达标（且仍在 scripted 状态、未达修订轮数上限），自动将评分表问题拼为 revisionNote 并投递下一轮脚本生成任务。校验结果不阻塞渲染。API 进程用于提交与查询运行状态，worker 进程用于执行。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import {
  BotReviewStatus,
  SCORECARD_DIMENSIONS,
  type Scorecard,
  ScorecardSubject,
  VideoGenerationStage,
  VideoGenerationStatus,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { REVIEWER_PORT, type ReviewerPort } from '@integrations/reviewer/reviewer.port'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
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
import { buildScriptReviewMaterial } from './script-review-material'
import {
  LIVE_JOB_STATES,
  STUDIO_STEP,
  type StudioJobData,
  studioJobId,
  toErrorMessage,
} from './video-studio.jobs'

/** 读到的次数被并发提交抢先改掉时重新读取的次数上限 */
const MAX_SUBMIT_TRIES = 3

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
  ) {
    this.reviewTimeoutMs = config.get('RAKAZO_REVIEW_TIMEOUT_MS', { infer: true })
    this.autoRevisePolicy = {
      enabled: config.get('VIDEO_SCRIPT_AUTO_REVISE_ENABLED', { infer: true }),
      minScore: config.get('VIDEO_SCRIPT_AUTO_REVISE_MIN_SCORE', { infer: true }),
      maxRounds: config.get('VIDEO_SCRIPT_AUTO_REVISE_MAX_ROUNDS', { infer: true }),
    }
  }

  /** 提交一次新的校验并返回新的校验次数；旧的评分表随之清空 */
  async submit(generationId: string): Promise<number> {
    for (let tries = 0; tries < MAX_SUBMIT_TRIES; tries += 1) {
      const current = await this.generationRepository.findOne({ where: { id: generationId } })
      if (!current) throw BusinessException.notFound('生成任务', generationId)
      if (!current.script) throw BusinessException.invalidState('请先生成脚本')
      const reviewAttempt = current.scriptReviewAttempt + 1
      const result = await this.generationRepository.update(
        { id: generationId, scriptReviewAttempt: current.scriptReviewAttempt },
        {
          scriptReviewStatus: BotReviewStatus.PENDING,
          scriptReviewAttempt: reviewAttempt,
          scriptReviewScorecard: null,
          scriptReviewError: null,
          scriptReviewUpdatedAt: new Date(),
        },
      )
      if (!result.affected) continue

      const jobId = scriptReviewJobId(generationId, reviewAttempt)
      try {
        await this.reviewQueue.add(
          JobName.STUDIO_SCRIPT_REVIEW,
          { generationId, reviewAttempt },
          { ...REVIEW_JOB_OPTIONS, jobId },
        )
      } catch (error) {
        await this.generationRepository.update(
          { id: generationId, scriptReviewAttempt: reviewAttempt },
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
    throw BusinessException.invalidState('脚本校验已被其他请求提交，请刷新后重试')
  }

  /** 提交失败只记录日志：调用方的主流程（脚本、渲染）已经成功，校验可以稍后手动重新提交 */
  async submitQuietly(generationId: string): Promise<void> {
    try {
      await this.submit(generationId)
    } catch (error) {
      this.logger.warn({
        msg: '提交脚本校验失败',
        generationId,
        reason: toErrorMessage(error),
      })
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

    await this.generationRepository.update(
      { id: generationId, scriptReviewAttempt: reviewAttempt },
      { scriptReviewStatus: BotReviewStatus.RUNNING, scriptReviewUpdatedAt: new Date() },
    )
    const material = buildScriptReviewMaterial({
      inputText: generation.inputText,
      hasImage: Boolean(generation.imageKey),
      imageDescription: generation.imageDescription,
      durationSec: generation.durationSec,
      aspectRatio: generation.aspectRatio,
      placement: generation.placement,
      market: generation.market,
      outputLanguage: generation.outputLanguage,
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
    })
    const { scorecard, durationMs } = await this.reviewer.review({
      idempotencyKey: jobId,
      subject: ScorecardSubject.VIDEO_SCRIPT,
      material,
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
        scriptReviewScorecard: scorecard,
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
    if (update.affected) {
      await this.triggerAutoReviseIfNeeded(generationId, scorecard)
    }
    return { id: generationId, skipped: false }
  }

  /** 校验未达标且任务仍处于 scripted、未超轮次上限时，自动投递一轮带修订意见的脚本生成任务 */
  private async triggerAutoReviseIfNeeded(
    generationId: string,
    scorecard: Scorecard,
  ): Promise<void> {
    const current = await this.generationRepository.findOne({ where: { id: generationId } })
    if (current?.status !== VideoGenerationStatus.SCRIPTED) return
    if (!shouldAutoReviseScript(scorecard, current.autoRevisionCount, this.autoRevisePolicy)) return

    const nextAttempt = current.attempt + 1
    const nextRound = current.autoRevisionCount + 1
    const update = await this.generationRepository.update(
      {
        id: generationId,
        status: VideoGenerationStatus.SCRIPTED,
        attempt: current.attempt,
        autoRevisionCount: current.autoRevisionCount,
      },
      {
        status: VideoGenerationStatus.SCRIPTING,
        attempt: nextAttempt,
        autoRevisionCount: nextRound,
        error: null,
        failedStage: null,
      },
    )
    if (!update.affected) return

    const revisionNote = buildAutoRevisionNote(scorecard)
    const jobId = studioJobId(generationId, STUDIO_STEP.SCRIPT, nextAttempt)
    try {
      await this.studioQueue.add(
        JobName.STUDIO_SCRIPT,
        { generationId, attempt: nextAttempt, revisionNote },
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
    }
  }

  /** 只在重试耗尽后调用；已被新提交取代的校验不受影响 */
  async markFailed(data: ScriptReviewJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '脚本校验失败', ...data, reason: message })
    await this.generationRepository.update(
      { id: data.generationId, scriptReviewAttempt: data.reviewAttempt },
      {
        scriptReviewStatus: BotReviewStatus.FAILED,
        scriptReviewError: message,
        scriptReviewUpdatedAt: new Date(),
      },
    )
  }
}
