/**
 * @file 视频分析执行服务
 * @description 执行 video-analysis 队列中的分析任务：按链接分析且还没有视频文件时先通过视频下载接口下载并按文件签名确认格式后写入存储（重新分析时复用已下载的文件；已有的是 mock 样例视频而当前能真实下载时重新下载）→ ffprobe 读取时长与尺寸 → 检测镜头切换并按镜头抽取关键帧 → Agent 查看关键帧（结合分析所属工作空间已完成的企业画像，让分析站在发起企业的角度），按剧本、运镜、产品与所选补充维度输出结构化分析 → 规范化并校验 → 条件回写 analyzed 与关键帧时间点，回写成功后提交 bot 校验并发布 video.analysis.analyzed 事件（带爆款内容 id）。只处理状态与 attempt 都与任务数据一致的分析任务，过期任务直接跳过；失败时把分析任务标记为 failed 并记录原因，再把错误抛给队列。
 */
import { extname } from 'path'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  buildEnterpriseProfileDigest,
  VIDEO_MAX_UPLOAD_BYTES,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import {
  VIDEO_DOWNLOAD_PORT,
  type VideoDownloadPort,
} from '@integrations/video-download/video-download.port'
import { sha256 } from '@utils/hash.util'
import { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { type VideoAnalysisAnalyzedEvent, VideoEvent } from '../video.events'
import { sniffVideo } from '../studio/media.util'
import { toErrorMessage } from '../studio/video-studio.jobs'
import { normalizeAnalysisResult } from './analysis-normalize'
import { analysisJsonSchema, buildAnalysisPrompt } from './analysis-prompt'
import { VideoAnalysisReviewService } from './video-analysis-review.service'
import {
  type AnalysisRunJobData,
  type AnalysisRunJobResult,
  analysisSourceStorageKey,
} from './video-analysis.jobs'
import { VideoFrameExtractor } from './video-frame-extractor'

interface SourceVideo {
  video: Buffer
  extension: string
}

@Injectable()
export class VideoAnalysisJobService {
  private readonly logger = new Logger(VideoAnalysisJobService.name)
  private readonly analysisTimeoutMs: number
  private readonly downloadTimeoutMs: number
  private readonly minFrames: number
  private readonly maxFrames: number
  private readonly sceneThreshold: number

  constructor(
    @InjectRepository(VideoAnalysisEntity)
    private readonly analysisRepository: Repository<VideoAnalysisEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(VIDEO_DOWNLOAD_PORT) private readonly downloader: VideoDownloadPort,
    private readonly frameExtractor: VideoFrameExtractor,
    private readonly reviewService: VideoAnalysisReviewService,
    config: ConfigService<Env, true>,
    private readonly events: EventEmitter2,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
  ) {
    this.analysisTimeoutMs = config.get('VIDEO_ANALYSIS_TIMEOUT_MS', { infer: true })
    this.downloadTimeoutMs = config.get('VIDEO_DOWNLOAD_TIMEOUT_MS', { infer: true })
    this.minFrames = config.get('VIDEO_ANALYSIS_FRAME_COUNT', { infer: true })
    this.maxFrames = Math.max(
      this.minFrames,
      config.get('VIDEO_ANALYSIS_MAX_FRAMES', { infer: true }),
    )
    this.sceneThreshold = config.get('VIDEO_ANALYSIS_SCENE_THRESHOLD', { infer: true })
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
      const source = await this.loadSource(analysis, jobId)
      if (!source) return { analysisId, skipped: true }
      const { probe, shots, frames } = await this.frameExtractor.extract({
        jobKey: jobId,
        video: source.video,
        extension: source.extension,
        minFrames: this.minFrames,
        maxFrames: this.maxFrames,
        sceneThreshold: this.sceneThreshold,
      })
      const profile = await this.enterpriseProfiles.resolveContentOrNull(analysis.profileId)
      const prompt = buildAnalysisPrompt({
        title: analysis.title,
        sourceUrl: analysis.sourceUrl,
        note: analysis.note,
        probe,
        shots,
        frames,
        aspects: analysis.aspects,
        reference: analysis.reference,
        profileDigest: profile ? buildEnterpriseProfileDigest(profile) : null,
      })
      const output = await this.agent.analyzeVideo({
        idempotencyKey: jobId,
        prompt,
        outputSchema: analysisJsonSchema(analysis.aspects),
        frames: frames.map(frame => frame.image),
        timeoutMs: this.analysisTimeoutMs,
      })
      const result = normalizeAnalysisResult(output.output, probe.durationSec, analysis.aspects)
      const update = await this.analysisRepository.update(
        { id: analysisId, status: VideoAnalysisStatus.ANALYZING, attempt },
        {
          status: VideoAnalysisStatus.ANALYZED,
          result,
          engine: output.engine,
          durationSec: probe.durationSec,
          width: probe.width,
          height: probe.height,
          frameTimes: frames.map(frame => frame.timeSec),
          error: null,
        },
      )
      this.logger.log({
        msg: '视频分析完成',
        analysisId,
        attempt,
        engine: output.engine,
        shots: shots.length,
        frames: frames.length,
        durationMs: output.durationMs,
        applied: Boolean(update.affected),
      })
      if (update.affected) {
        await this.submitReview(analysisId)
        this.emitAnalyzed({ analysisId, socialVideoId: analysis.socialVideoId })
      }
      return { analysisId, skipped: false }
    } catch (error) {
      await this.markFailed(analysisId, attempt, error)
      throw error
    }
  }

  /** 已有视频文件时直接读取；还没有视频（按链接分析的首次执行），或已有的是样例视频而现在能真实下载时，先下载，写入存储后条件回写文件信息，返回 undefined 表示任务已过期 */
  private async loadSource(
    analysis: VideoAnalysisEntity,
    jobId: string,
  ): Promise<SourceVideo | undefined> {
    if (analysis.storageKey && !this.shouldRedownload(analysis)) {
      const video = await this.storage.get(analysis.storageKey)
      if (!video) throw new Error(`视频文件不存在：${analysis.storageKey}`)
      return { video, extension: extname(analysis.storageKey).slice(1) }
    }
    if (!analysis.sourceUrl) throw new Error('没有视频文件，也没有可以下载的视频链接')

    const startedAt = Date.now()
    const { bytes } = await this.downloader.download({
      url: analysis.sourceUrl,
      maxBytes: VIDEO_MAX_UPLOAD_BYTES,
      timeoutMs: this.downloadTimeoutMs,
      jobKey: jobId,
    })
    const sniffed = sniffVideo(bytes)
    if (!sniffed) throw new Error('下载到的文件不是 MP4、MOV 或 WebM 视频')
    const storageKey = analysisSourceStorageKey(analysis.id, sniffed.extension)
    await this.storage.put({ key: storageKey, body: bytes, contentType: sniffed.contentType })
    const update = await this.analysisRepository.update(
      { id: analysis.id, status: VideoAnalysisStatus.ANALYZING, attempt: analysis.attempt },
      {
        storageKey,
        contentType: sniffed.contentType,
        bytes: bytes.length,
        sha256: sha256(bytes),
        mediaSimulated: this.downloader.simulated,
      },
    )
    this.logger.log({
      msg: '已下载待分析视频',
      analysisId: analysis.id,
      attempt: analysis.attempt,
      engine: this.downloader.engine.id,
      replacedSimulated: Boolean(analysis.storageKey),
      bytes: bytes.length,
      durationMs: Date.now() - startedAt,
      applied: Boolean(update.affected),
    })
    return update.affected ? { video: bytes, extension: sniffed.extension } : undefined
  }

  /** mock 下载的样例视频与链接内容无关，切换到真实下载后要重新下载；仍是 mock 下载时复用 */
  private shouldRedownload(analysis: VideoAnalysisEntity): boolean {
    return analysis.mediaSimulated && !this.downloader.simulated && Boolean(analysis.sourceUrl)
  }

  /** 分析结果已经保存，校验提交失败不应把分析标记为失败；用户可以手动重新校验 */
  private async submitReview(analysisId: string): Promise<void> {
    try {
      await this.reviewService.submit(analysisId)
    } catch (error) {
      this.logger.warn({ msg: '提交视频分析校验失败', analysisId, reason: toErrorMessage(error) })
    }
  }

  /** 订阅方的失败不应让已保存的分析结果被标记为失败 */
  private emitAnalyzed(event: VideoAnalysisAnalyzedEvent): void {
    try {
      this.events.emit(VideoEvent.ANALYSIS_ANALYZED, event)
    } catch (error) {
      this.logger.warn({
        msg: '发布视频分析完成事件失败',
        analysisId: event.analysisId,
        reason: toErrorMessage(error),
      })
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
