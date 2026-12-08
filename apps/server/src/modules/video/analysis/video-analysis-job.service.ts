/**
 * @file 视频分析执行服务
 * @description 执行 video-analysis 队列中的分析任务：从存储读出视频 → ffprobe 读取时长与尺寸 → 均匀抽取关键帧 → Agent 查看关键帧输出结构化分析 → 规范化并校验 → 条件回写 analyzed，回写成功后提交 bot 校验。只处理状态与 attempt 都与任务数据一致的分析任务，过期任务直接跳过；失败时把分析任务标记为 failed 并记录原因，再把错误抛给队列。
 */
import { extname } from 'path'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { VideoAnalysisStatus } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { toErrorMessage } from '../studio/video-studio.jobs'
import { normalizeAnalysisResult } from './analysis-normalize'
import { ANALYSIS_JSON_SCHEMA, buildAnalysisPrompt } from './analysis-prompt'
import { VideoAnalysisReviewService } from './video-analysis-review.service'
import type { AnalysisRunJobData, AnalysisRunJobResult } from './video-analysis.jobs'
import { VideoFrameExtractor } from './video-frame-extractor'

@Injectable()
export class VideoAnalysisJobService {
  private readonly logger = new Logger(VideoAnalysisJobService.name)
  private readonly analysisTimeoutMs: number
  private readonly frameCount: number

  constructor(
    @InjectRepository(VideoAnalysisEntity)
    private readonly analysisRepository: Repository<VideoAnalysisEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly frameExtractor: VideoFrameExtractor,
    private readonly reviewService: VideoAnalysisReviewService,
    config: ConfigService<Env, true>,
  ) {
    this.analysisTimeoutMs = config.get('VIDEO_ANALYSIS_TIMEOUT_MS', { infer: true })
    this.frameCount = config.get('VIDEO_ANALYSIS_FRAME_COUNT', { infer: true })
  }

  async run(data: AnalysisRunJobData, jobId: string): Promise<AnalysisRunJobResult> {
    const { analysisId, attempt } = data
    const analysis = await this.analysisRepository.findOne({ where: { id: analysisId } })
    if (analysis?.status !== VideoAnalysisStatus.ANALYZING || analysis.attempt !== attempt) {
      this.logger.warn({
        msg: '跳过过期的视频分析任务',
        analysisId,
        attempt,
        currentAttempt: analysis?.attempt,
        currentStatus: analysis?.status,
      })
      return { analysisId, skipped: true }
    }

    try {
      const video = await this.storage.get(analysis.storageKey)
      if (!video) throw new Error(`视频文件不存在：${analysis.storageKey}`)
      const { probe, frames } = await this.frameExtractor.extract({
        jobKey: jobId,
        video,
        extension: extname(analysis.storageKey).slice(1),
        frameCount: this.frameCount,
      })
      const prompt = buildAnalysisPrompt({
        title: analysis.title,
        sourceUrl: analysis.sourceUrl,
        note: analysis.note,
        probe,
        frameTimes: frames.map(frame => frame.timeSec),
      })
      const output = await this.agent.analyzeVideo({
        idempotencyKey: jobId,
        prompt,
        outputSchema: ANALYSIS_JSON_SCHEMA,
        frames: frames.map(frame => frame.image),
        timeoutMs: this.analysisTimeoutMs,
      })
      const result = normalizeAnalysisResult(output.output, probe.durationSec)
      const update = await this.analysisRepository.update(
        { id: analysisId, status: VideoAnalysisStatus.ANALYZING, attempt },
        {
          status: VideoAnalysisStatus.ANALYZED,
          result,
          engine: output.engine,
          durationSec: probe.durationSec,
          width: probe.width,
          height: probe.height,
          error: null,
        },
      )
      this.logger.log({
        msg: '视频分析完成',
        analysisId,
        attempt,
        engine: output.engine,
        frames: frames.length,
        durationMs: output.durationMs,
        applied: Boolean(update.affected),
      })
      if (update.affected) await this.submitReview(analysisId)
      return { analysisId, skipped: false }
    } catch (error) {
      await this.markFailed(analysisId, attempt, error)
      throw error
    }
  }

  /** 分析结果已经保存，校验提交失败不应把分析标记为失败；用户可以手动重新校验 */
  private async submitReview(analysisId: string): Promise<void> {
    try {
      await this.reviewService.submit(analysisId)
    } catch (error) {
      this.logger.warn({ msg: '提交视频分析校验失败', analysisId, reason: toErrorMessage(error) })
    }
  }

  private async markFailed(analysisId: string, attempt: number, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '视频分析失败', analysisId, attempt, reason: message })
    try {
      await this.analysisRepository.update(
        { id: analysisId, status: VideoAnalysisStatus.ANALYZING, attempt },
        { status: VideoAnalysisStatus.FAILED, error: message },
      )
    } catch (bookkeeping) {
      // 原始错误对排查更有用，记录状态失败只写日志
      this.logger.error({
        msg: '记录视频分析失败状态时出错',
        analysisId,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
