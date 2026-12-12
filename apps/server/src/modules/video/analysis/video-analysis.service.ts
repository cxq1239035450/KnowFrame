/**
 * @file 视频分析服务
 * @description 当前企业视频分析任务的上传创建、按链接创建（视频由分析任务下载；带爆款内容 id 时企业内同一条内容只保留一个分析任务，重复提交返回已有任务）、列表（可按状态、来源与爆款内容 id 过滤）、详情、媒体定位（只确认存在与大小，内容由媒体交付服务流式写出）、重新分析与重新校验。上传文件由 multer 写入临时文件，按文件签名识别格式、流式计算 sha256 后流式写入存储，提交分析时先用带 attempt 的条件更新推进到 analyzing（防止并发重复提交），提交成功后再按确定性 jobId 投递 video-analysis 队列；执行中的分析或校验不允许再次提交，队列中已没有对应任务的“中断”状态可以重新提交。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { type FindOptionsWhere, In, Repository } from 'typeorm'
import {
  type CreateVideoAnalysisLinkRequest,
  type CreateVideoAnalysisRequest,
  type PageResult,
  type VideoAnalysis,
  type VideoAnalysisListQuery,
  VideoAnalysisOrigin,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { assertWorkspaceReference, workspaceProfileId } from '@common/workspace/workspace-owner'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { isUniqueViolation } from '@utils/db-error.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import type { StoredMedia } from '../studio/media.util'
import { inspectUploadedVideo, type UploadedVideoFile } from '../studio/video-upload'
import { LIVE_JOB_STATES, toErrorMessage } from '../studio/video-studio.jobs'
import { resolveAnalysisTitle } from './analysis-upload'
import { canReview, VideoAnalysisReviewService } from './video-analysis-review.service'
import {
  type AnalysisRunJobData,
  analysisRunJobId,
  analysisSourceStorageKey,
} from './video-analysis.jobs'
import { type AnalysisRuntime, toVideoAnalysisView } from './video-analysis.mapper'

/** multer 磁盘存储解析出的上传文件中本服务用到的部分 */
export type UploadedAnalysisVideo = UploadedVideoFile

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
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
  ) {}

  async create(
    input: CreateVideoAnalysisRequest,
    file: UploadedAnalysisVideo | undefined,
  ): Promise<VideoAnalysis> {
    const profileId = workspaceProfileId(input.profileId)
    const video = await inspectUploadedVideo(file)
    const { sniffed } = video
    if (input.profileId) await this.enterpriseProfiles.resolveContentForPrompt(profileId)

    const id = randomUUID()
    const storageKey = analysisSourceStorageKey(id, sniffed.extension)
    await this.storage.putFile({
      key: storageKey,
      filePath: video.path,
      contentType: sniffed.contentType,
    })
    const analysis = this.newAnalysis({
      id,
      title: resolveAnalysisTitle(input.title, file?.originalname, new Date()),
      sourceUrl: input.sourceUrl ?? null,
      note: input.note ?? null,
      origin: VideoAnalysisOrigin.UPLOAD,
      socialVideoId: null,
      profileId,
      aspects: input.aspects,
      reference: null,
      storageKey,
      contentType: sniffed.contentType,
      bytes: video.bytes,
      sha256: video.sha256,
    })
    await this.analysisRepository.insert(analysis)
    this.logger.log({ msg: '已创建视频分析任务', analysisId: id, bytes: analysis.bytes })
    await this.submitRun(analysis)
    return this.get(id)
  }

  /** 按链接创建分析；同一条爆款内容已有分析任务时直接返回，不重复分析 */
  async createFromLink(input: CreateVideoAnalysisLinkRequest): Promise<VideoAnalysis> {
    const profileId = workspaceProfileId(input.profileId)
    if (input.profileId) await this.enterpriseProfiles.resolveContentForPrompt(profileId)
    const socialVideoId = input.socialVideoId ?? null
    if (socialVideoId) {
      await assertWorkspaceReference(this.analysisRepository.manager, 'socialVideo', socialVideoId)
      const existing = await this.analysisRepository.findOne({ where: { socialVideoId } })
      if (existing) return this.get(existing.id)
    }
    const id = randomUUID()
    const analysis = this.newAnalysis({
      id,
      title: resolveAnalysisTitle(input.title, undefined, new Date()),
      sourceUrl: input.url,
      note: input.note ?? null,
      origin: socialVideoId ? VideoAnalysisOrigin.SOCIAL : VideoAnalysisOrigin.LINK,
      socialVideoId,
      profileId,
      aspects: input.aspects,
      reference: input.reference ?? null,
      storageKey: null,
      contentType: null,
      bytes: null,
      sha256: null,
    })
    try {
      await this.analysisRepository.insert(analysis)
    } catch (error) {
      if (!socialVideoId || !isUniqueViolation(error)) throw error
      const existing = await this.analysisRepository.findOne({ where: { socialVideoId } })
      if (!existing) throw error
      return this.get(existing.id)
    }
    this.logger.log({
      msg: '已按链接创建视频分析任务',
      analysisId: id,
      origin: analysis.origin,
      socialVideoId,
    })
    await this.submitRun(analysis)
    return this.get(id)
  }

  async list(query: VideoAnalysisListQuery): Promise<PageResult<VideoAnalysis>> {
    const where: FindOptionsWhere<VideoAnalysisEntity> = {
      ...(query.status && { status: query.status }),
      ...(query.origin && { origin: query.origin }),
      ...(query.socialVideoIds && { socialVideoId: In(query.socialVideoIds) }),
    }
    const [analyses, total] = await this.analysisRepository.findAndCount({
      where,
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

  async getMedia(id: string): Promise<StoredMedia> {
    const analysis = await this.findOrFail(id)
    const { storageKey, contentType } = analysis
    const stat = storageKey && contentType ? await this.storage.stat(storageKey) : null
    if (!storageKey || !contentType || !stat) throw BusinessException.notFound('视频文件', id)
    return { key: storageKey, contentType, size: stat.size }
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

  private newAnalysis(
    fields: Pick<
      VideoAnalysisEntity,
      | 'id'
      | 'title'
      | 'sourceUrl'
      | 'note'
      | 'origin'
      | 'socialVideoId'
      | 'profileId'
      | 'aspects'
      | 'reference'
      | 'storageKey'
      | 'contentType'
      | 'bytes'
      | 'sha256'
    >,
  ): VideoAnalysisEntity {
    return this.analysisRepository.create({
      ...fields,
      mediaSimulated: false,
      durationSec: null,
      width: null,
      height: null,
      frameTimes: null,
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
      await this.analysisQueue.add(JobName.ANALYSIS_RUN, workspaceJob({ analysisId, attempt }), {
        ...DEFAULT_JOB_OPTIONS,
        attempts: 1,
        jobId,
      })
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
