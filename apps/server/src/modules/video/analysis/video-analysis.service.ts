/**
 * @file 视频分析服务
 * @description 视频分析任务的上传创建、列表、详情、媒体读取、重新分析与重新校验。上传时按文件签名识别格式并写入存储，提交分析时先用带 attempt 的条件更新推进到 analyzing（防止并发重复提交），提交成功后再按确定性 jobId 投递 video-analysis 队列；执行中的分析或校验不允许再次提交，队列中已没有对应任务的“中断”状态可以重新提交。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import {
  type CreateVideoAnalysisRequest,
  ErrorCode,
  type PageResult,
  VIDEO_MAX_UPLOAD_BYTES,
  type VideoAnalysis,
  type VideoAnalysisListQuery,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { sniffVideo, type StoredObject } from '../studio/media.util'
import { LIVE_JOB_STATES, toErrorMessage } from '../studio/video-studio.jobs'
import { resolveAnalysisTitle } from './analysis-upload'
import { canReview, VideoAnalysisReviewService } from './video-analysis-review.service'
import { type AnalysisRunJobData, analysisRunJobId } from './video-analysis.jobs'
import { type AnalysisRuntime, toVideoAnalysisView } from './video-analysis.mapper'

/** multer 解析出的上传文件中本服务用到的部分 */
export interface UploadedAnalysisVideo {
  buffer: Buffer
  size: number
  originalname?: string
}

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

@Injectable()
export class VideoAnalysisService {
  private readonly logger = new Logger(VideoAnalysisService.name)

  constructor(
    @InjectRepository(VideoAnalysisEntity)
    private readonly analysisRepository: Repository<VideoAnalysisEntity>,
    @InjectQueue(QueueName.VIDEO_ANALYSIS)
    private readonly analysisQueue: Queue<AnalysisRunJobData>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly reviewService: VideoAnalysisReviewService,
  ) {}

  async create(
    input: CreateVideoAnalysisRequest,
    file: UploadedAnalysisVideo | undefined,
  ): Promise<VideoAnalysis> {
    if (!file || file.buffer.length === 0) throw validationFailed('请上传视频文件')
    if (file.size > VIDEO_MAX_UPLOAD_BYTES || file.buffer.length > VIDEO_MAX_UPLOAD_BYTES) {
      throw validationFailed(`视频不能超过 ${VIDEO_MAX_UPLOAD_BYTES / 1024 / 1024} MB`)
    }
    const sniffed = sniffVideo(file.buffer)
    if (!sniffed) throw validationFailed('只支持 MP4、MOV、WebM 视频')

    const id = randomUUID()
    const storageKey = `video-analysis/${id}/source.${sniffed.extension}`
    await this.storage.put({ key: storageKey, body: file.buffer, contentType: sniffed.contentType })
    const analysis = this.analysisRepository.create({
      id,
      title: resolveAnalysisTitle(input.title, file.originalname, new Date()),
      sourceUrl: input.sourceUrl ?? null,
      note: input.note ?? null,
      storageKey,
      contentType: sniffed.contentType,
      bytes: file.buffer.length,
      sha256: sha256(file.buffer),
      durationSec: null,
      width: null,
      height: null,
      status: VideoAnalysisStatus.PENDING,
      error: null,
      engine: null,
      result: null,
      attempt: 0,
      reviewStatus: null,
      reviewScorecard: null,
      reviewError: null,
      reviewAttempt: 0,
      reviewUpdatedAt: null,
      candidateId: null,
    })
    await this.analysisRepository.insert(analysis)
    this.logger.log({ msg: '已创建视频分析任务', analysisId: id, bytes: analysis.bytes })
    await this.submitRun(analysis)
    return this.get(id)
  }

  async list(query: VideoAnalysisListQuery): Promise<PageResult<VideoAnalysis>> {
    const [analyses, total] = await this.analysisRepository.findAndCount({
      where: query.status ? { status: query.status } : {},
      order: { createdAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    const views = await Promise.all(
      analyses.map(async item => toVideoAnalysisView(item, await this.runtimeOf(item))),
    )
    return toPageResult(views, total, query)
  }

  async get(id: string): Promise<VideoAnalysis> {
    const analysis = await this.findOrFail(id)
    return toVideoAnalysisView(analysis, await this.runtimeOf(analysis))
  }

  async getMedia(id: string): Promise<StoredObject> {
    const analysis = await this.findOrFail(id)
    const body = await this.storage.get(analysis.storageKey)
    if (!body) throw BusinessException.notFound('视频文件', id)
    return { body, contentType: analysis.contentType }
  }

  /** 重新分析；分析仍在队列中执行时返回 409 */
  async rerun(id: string): Promise<VideoAnalysis> {
    const analysis = await this.findOrFail(id)
    const { running } = await this.runtimeOf(analysis)
    if (running) throw BusinessException.invalidState('该视频正在分析中，请稍后再试')
    await this.submitRun(analysis)
    return this.get(id)
  }

  /** 重新校验分析结果；还没有完成分析或校验仍在执行时返回 409 */
  async rereview(id: string): Promise<VideoAnalysis> {
    const analysis = await this.findOrFail(id)
    if (!canReview(analysis)) throw BusinessException.invalidState('请先完成分析再校验')
    if (await this.reviewService.isRunning(analysis)) {
      throw BusinessException.invalidState('校验正在进行中，请稍后再试')
    }
    await this.reviewService.submit(id)
    return this.get(id)
  }

  private async findOrFail(id: string): Promise<VideoAnalysisEntity> {
    const analysis = await this.analysisRepository.findOne({ where: { id } })
    if (!analysis) throw BusinessException.notFound('视频分析', id)
    return analysis
  }

  /** 状态显示分析中时，以当前 attempt 对应的队列任务是否还在排队或执行来判断 */
  private async runtimeOf(analysis: VideoAnalysisEntity): Promise<AnalysisRuntime> {
    const reviewRunning = await this.reviewService.isRunning(analysis)
    if (analysis.status !== VideoAnalysisStatus.ANALYZING) {
      return { running: false, interrupted: false, reviewRunning }
    }
    const state = await this.analysisQueue.getJobState(
      analysisRunJobId(analysis.id, analysis.attempt),
    )
    const running = LIVE_JOB_STATES.has(state)
    return { running, interrupted: !running, reviewRunning }
  }

  private async submitRun(current: VideoAnalysisEntity): Promise<void> {
    const analysisId = current.id
    const attempt = current.attempt + 1
    const result = await this.analysisRepository.update(
      { id: analysisId, attempt: current.attempt },
      { status: VideoAnalysisStatus.ANALYZING, attempt, error: null },
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该视频分析已被其他请求提交，请刷新后重试')
    }

    const jobId = analysisRunJobId(analysisId, attempt)
    try {
      // 分析耗时长、成本高，失败后由用户决定是否重新提交，不自动重试
      await this.analysisQueue.add(
        JobName.ANALYSIS_RUN,
        { analysisId, attempt },
        { ...DEFAULT_JOB_OPTIONS, attempts: 1, jobId },
      )
    } catch (error) {
      await this.analysisRepository.update(
        { id: analysisId, attempt, status: VideoAnalysisStatus.ANALYZING },
        { status: VideoAnalysisStatus.FAILED, error: toErrorMessage(error, '下发任务失败：') },
      )
      throw error
    }
    this.logger.log({ msg: '已提交视频分析任务', analysisId, attempt, jobId })
  }
}
