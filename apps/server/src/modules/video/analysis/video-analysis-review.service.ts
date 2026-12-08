/**
 * @file 视频分析 bot 校验服务
 * @description 提交与执行视频分析结果的 bot 校验：提交时用带 reviewAttempt 的条件更新把校验置为 pending 并令次数 + 1，提交成功后再按确定性 jobId 投递 video-review 队列；执行时只处理次数与任务数据一致的校验，组织校验材料交给 bot 生成评分表，再把分析结果连同评分表提交入库审批（幂等键 video-analysis:<id>，Agent 评估与人工审批由知识库模块完成），最后条件回写评分表与候选 id。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import {
  BotReviewStatus,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  SCORECARD_DIMENSIONS,
  type Scorecard,
  ScorecardSubject,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { REVIEWER_PORT, type ReviewerPort } from '@integrations/reviewer/reviewer.port'
import { KnowledgeCandidateService } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import {
  type AnalysisReviewJobData,
  analysisReviewJobId,
  isReviewInFlight,
  REVIEW_JOB_OPTIONS,
  type VideoReviewJobResult,
} from '../review/video-review.jobs'
import { LIVE_JOB_STATES, toErrorMessage } from '../studio/video-studio.jobs'
import { buildAnalysisKnowledgeContent, buildAnalysisReviewMaterial } from './analysis-material'
import { planFrameTimestamps } from './video-frames'

const MAX_SUBMIT_TRIES = 3
const KNOWLEDGE_CATEGORY = 'video-analysis'

export const analysisSourceKey = (analysisId: string): string => `video-analysis:${analysisId}`

@Injectable()
export class VideoAnalysisReviewService {
  private readonly logger = new Logger(VideoAnalysisReviewService.name)
  private readonly reviewTimeoutMs: number
  private readonly frameCount: number

  constructor(
    @InjectRepository(VideoAnalysisEntity)
    private readonly analysisRepository: Repository<VideoAnalysisEntity>,
    @InjectQueue(QueueName.VIDEO_REVIEW)
    private readonly reviewQueue: Queue<AnalysisReviewJobData>,
    @Inject(REVIEWER_PORT) private readonly reviewer: ReviewerPort,
    private readonly candidates: KnowledgeCandidateService,
    config: ConfigService<Env, true>,
  ) {
    this.reviewTimeoutMs = config.get('RAKAZO_REVIEW_TIMEOUT_MS', { infer: true })
    this.frameCount = config.get('VIDEO_ANALYSIS_FRAME_COUNT', { infer: true })
  }

  /** 提交一次新的校验并返回新的校验次数；旧的评分表随之清空 */
  async submit(analysisId: string): Promise<number> {
    for (let tries = 0; tries < MAX_SUBMIT_TRIES; tries += 1) {
      const current = await this.analysisRepository.findOne({ where: { id: analysisId } })
      if (!current) throw BusinessException.notFound('视频分析', analysisId)
      if (!current.result) throw BusinessException.invalidState('请先完成分析')
      const reviewAttempt = current.reviewAttempt + 1
      const result = await this.analysisRepository.update(
        { id: analysisId, reviewAttempt: current.reviewAttempt },
        {
          reviewStatus: BotReviewStatus.PENDING,
          reviewAttempt,
          reviewScorecard: null,
          reviewError: null,
          reviewUpdatedAt: new Date(),
        },
      )
      if (!result.affected) continue

      const jobId = analysisReviewJobId(analysisId, reviewAttempt)
      try {
        await this.reviewQueue.add(
          JobName.ANALYSIS_REVIEW,
          { analysisId, reviewAttempt },
          { ...REVIEW_JOB_OPTIONS, jobId },
        )
      } catch (error) {
        await this.analysisRepository.update(
          { id: analysisId, reviewAttempt },
          {
            reviewStatus: BotReviewStatus.FAILED,
            reviewError: toErrorMessage(error, '下发校验任务失败：'),
            reviewUpdatedAt: new Date(),
          },
        )
        throw error
      }
      this.logger.log({ msg: '已提交视频分析校验', analysisId, reviewAttempt, jobId })
      return reviewAttempt
    }
    throw BusinessException.invalidState('校验已被其他请求提交，请刷新后重试')
  }

  async isRunning(analysis: VideoAnalysisEntity): Promise<boolean> {
    if (!isReviewInFlight(analysis.reviewStatus)) return false
    const state = await this.reviewQueue.getJobState(
      analysisReviewJobId(analysis.id, analysis.reviewAttempt),
    )
    return LIVE_JOB_STATES.has(state)
  }

  async run(data: AnalysisReviewJobData, jobId: string): Promise<VideoReviewJobResult> {
    const { analysisId, reviewAttempt } = data
    const analysis = await this.analysisRepository.findOne({ where: { id: analysisId } })
    const result = analysis?.result
    if (
      !analysis ||
      !result ||
      analysis.reviewAttempt !== reviewAttempt ||
      !isReviewInFlight(analysis.reviewStatus)
    ) {
      this.logger.warn({
        msg: '跳过过期的视频分析校验任务',
        analysisId,
        reviewAttempt,
        currentReviewAttempt: analysis?.reviewAttempt,
        currentReviewStatus: analysis?.reviewStatus,
      })
      return { id: analysisId, skipped: true }
    }

    await this.analysisRepository.update(
      { id: analysisId, reviewAttempt },
      { reviewStatus: BotReviewStatus.RUNNING, reviewUpdatedAt: new Date() },
    )
    const document = {
      title: analysis.title,
      sourceUrl: analysis.sourceUrl,
      note: analysis.note,
      durationSec: analysis.durationSec,
      width: analysis.width,
      height: analysis.height,
      result,
    }
    const { scorecard, durationMs } = await this.reviewer.review({
      idempotencyKey: jobId,
      subject: ScorecardSubject.VIDEO_ANALYSIS,
      material: buildAnalysisReviewMaterial({
        ...document,
        frameTimes: planFrameTimestamps(analysis.durationSec, this.frameCount),
      }),
      dimensions: SCORECARD_DIMENSIONS[ScorecardSubject.VIDEO_ANALYSIS],
      timeoutMs: this.reviewTimeoutMs,
    })
    // 先提交候选再回写“已完成”：提交失败时任务重试，bot 与候选提交都按幂等键复用，不会重复
    const candidateId = await this.submitCandidate(analysis, scorecard, document)
    const update = await this.analysisRepository.update(
      { id: analysisId, reviewAttempt, reviewStatus: BotReviewStatus.RUNNING },
      {
        reviewStatus: BotReviewStatus.COMPLETED,
        reviewScorecard: scorecard,
        reviewError: null,
        reviewUpdatedAt: new Date(),
        ...(candidateId && { candidateId }),
      },
    )
    this.logger.log({
      msg: '视频分析校验完成',
      analysisId,
      reviewAttempt,
      verdict: scorecard.verdict,
      score: scorecard.score,
      candidateId,
      durationMs,
      applied: Boolean(update.affected),
    })
    return { id: analysisId, skipped: false, candidateId }
  }

  /** 只在重试耗尽后调用；已被新提交取代的校验不受影响 */
  async markFailed(data: AnalysisReviewJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '视频分析校验失败', ...data, reason: message })
    await this.analysisRepository.update(
      { id: data.analysisId, reviewAttempt: data.reviewAttempt },
      {
        reviewStatus: BotReviewStatus.FAILED,
        reviewError: message,
        reviewUpdatedAt: new Date(),
      },
    )
  }

  private async submitCandidate(
    analysis: VideoAnalysisEntity,
    scorecard: Scorecard,
    document: Parameters<typeof buildAnalysisKnowledgeContent>[0],
  ): Promise<string | null> {
    const sourceKey = analysisSourceKey(analysis.id)
    const { candidateIds } = await this.candidates.submit([
      {
        source: KnowledgeCandidateSource.VIDEO_ANALYSIS,
        sourceRef: analysis.id,
        sourceKey,
        kind: KnowledgeEntryKind.ANALYSIS,
        title: `视频分析：${analysis.title}`,
        content: buildAnalysisKnowledgeContent(document),
        sourceUrl: analysis.sourceUrl,
        category: KNOWLEDGE_CATEGORY,
        metadata: {
          analysisId: analysis.id,
          durationSec: analysis.durationSec,
          engine: analysis.engine,
          scorecard: { verdict: scorecard.verdict, score: scorecard.score },
        },
        scorecard,
      },
    ])
    return candidateIds.get(sourceKey) ?? null
  }
}

/** 只有已完成分析的任务可以校验 */
export function canReview(analysis: VideoAnalysisEntity): boolean {
  return analysis.status === VideoAnalysisStatus.ANALYZED && Boolean(analysis.result)
}
