/**
 * @file 视频发布服务
 * @description 成片发布到社媒平台的提交、重新发布、列表、汇总、单条趋势与数据同步。一次可选多个投放位置，每个投放位置一条发布记录（同一成片同一投放位置唯一）：已发布或发布中的保持不变，失败或中断的在原记录上重新发布；文案与 Hashtag 不传时取生成任务的发布文案与推荐 Hashtag。提交时先用带 attempt 的条件更新推进到 publishing，再按确定性 jobId 投递 video-publish 队列。数据同步在请求内逐条调用发布能力（演示规模），单条失败只计数不中断。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { type FindOptionsOrder, type FindOptionsWhere, In, Repository } from 'typeorm'
import {
  type CreateVideoPublicationsRequest,
  type CreateVideoPublicationsResult,
  findPublishPlacement,
  type PageResult,
  type PublishPlacement,
  type SyncVideoPublicationMetricsRequest,
  type SyncVideoPublicationMetricsResult,
  VIDEO_PUBLICATION_MAX_TREND_POINTS,
  VIDEO_PUBLICATION_STALE_MINUTES,
  type VideoPublication,
  type VideoPublicationListQuery,
  VideoPublicationSort,
  type VideoPublicationStats,
  type VideoPublicationStatsQuery,
  VideoPublicationStatus,
  type VideoPublicationTrend,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { isUniqueViolation } from '@utils/db-error.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { LIVE_JOB_STATES, toErrorMessage } from '@utils/queue-job.util'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoPublicationSnapshotEntity } from '../entities/video-publication-snapshot.entity'
import { VideoPublicationEntity } from '../entities/video-publication.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import { isMetricsStale, summarizePublications } from './publication-metrics'
import { type PublishJobData, publishJobId } from './video-publication.jobs'
import {
  type PublicationRuntime,
  toMetricPoint,
  toVideoPublicationView,
} from './video-publication.mapper'
import { VideoPublicationMetricsService } from './video-publication-metrics.service'

const SORT_ORDER: Record<VideoPublicationSort, FindOptionsOrder<VideoPublicationEntity>> = {
  [VideoPublicationSort.RECENT]: { createdAt: 'DESC', id: 'DESC' },
  [VideoPublicationSort.VIEWS]: { views: 'DESC', createdAt: 'DESC', id: 'DESC' },
  [VideoPublicationSort.ENGAGEMENT]: { engagementRate: 'DESC', createdAt: 'DESC', id: 'DESC' },
}

/** 同步数据时同时请求发布能力的条数，避免一次刷新全部时打满外部接口 */
const SYNC_CONCURRENCY = 5

function filtersOf(
  query: VideoPublicationStatsQuery & { renderIds?: readonly string[] },
): FindOptionsWhere<VideoPublicationEntity> {
  const where: FindOptionsWhere<VideoPublicationEntity> = {}
  if (query.platform) where.platform = query.platform
  if (query.placement) where.placement = query.placement
  if (query.status) where.status = query.status
  if (query.renderId) where.renderId = query.renderId
  else if (query.renderIds?.length) where.renderId = In([...query.renderIds])
  return where
}

interface PublishContent {
  caption: string
  hashtags: string[]
}

@Injectable()
export class VideoPublicationService {
  private readonly logger = new Logger(VideoPublicationService.name)

  constructor(
    @InjectRepository(VideoPublicationEntity)
    private readonly publicationRepository: Repository<VideoPublicationEntity>,
    @InjectRepository(VideoPublicationSnapshotEntity)
    private readonly snapshotRepository: Repository<VideoPublicationSnapshotEntity>,
    @InjectRepository(VideoRenderEntity)
    private readonly renderRepository: Repository<VideoRenderEntity>,
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectQueue(QueueName.VIDEO_PUBLISH)
    private readonly publishQueue: Queue<PublishJobData>,
    private readonly metricsService: VideoPublicationMetricsService,
  ) {}

  async create(input: CreateVideoPublicationsRequest): Promise<CreateVideoPublicationsResult> {
    const render = await this.renderRepository.findOne({ where: { id: input.renderId } })
    if (!render) throw BusinessException.notFound('成片', input.renderId)
    const generation = render.generationId
      ? await this.generationRepository.findOne({ where: { id: render.generationId } })
      : null
    const content: PublishContent = {
      caption: input.caption ?? generation?.publishCopy ?? '',
      hashtags: input.hashtags ?? generation?.hashtags ?? [],
    }

    const submitted: PublishPlacement[] = []
    const existing: PublishPlacement[] = []
    const items: VideoPublication[] = []
    for (const placement of input.placements) {
      const current = await this.publicationRepository.findOne({
        where: { renderId: render.id, placement },
      })
      const resubmittable = current ? await this.canResubmit(current) : true
      if (!resubmittable) {
        existing.push(placement)
      } else {
        const publication =
          current ?? (await this.insertPublication(render, generation, placement, content))
        if (publication) {
          await this.submit(publication, current ? { ...content, title: render.title } : {})
          submitted.push(placement)
        } else {
          existing.push(placement)
        }
      }
      const saved = await this.publicationRepository.findOne({
        where: { renderId: render.id, placement },
      })
      if (saved) items.push(await this.toView(saved))
    }
    this.logger.log({ msg: '已提交成片发布', renderId: render.id, submitted, existing })
    return { items, submitted, existing }
  }

  /** 重新发布失败或中断的记录；已发布或仍在发布中时返回 409 */
  async retry(id: string): Promise<VideoPublication> {
    const publication = await this.findOrFail(id)
    if (publication.status === VideoPublicationStatus.PUBLISHED) {
      throw BusinessException.invalidState('该投放位置已发布成功，无需重新发布')
    }
    if (!(await this.canResubmit(publication))) {
      throw BusinessException.invalidState('该投放位置正在发布中，请稍后再试')
    }
    await this.submit(publication, {})
    return this.get(id)
  }

  async list(query: VideoPublicationListQuery): Promise<PageResult<VideoPublication>> {
    const [rows, total] = await this.publicationRepository.findAndCount({
      where: filtersOf(query),
      order: SORT_ORDER[query.sort],
      ...toSkipTake(query),
    })
    const views = await Promise.all(rows.map(row => this.toView(row)))
    return toPageResult(views, total, query)
  }

  async stats(query: VideoPublicationStatsQuery): Promise<VideoPublicationStats> {
    const rows = await this.publicationRepository.find({
      where: filtersOf(query),
      select: { id: true, status: true, metrics: true },
    })
    return summarizePublications(rows)
  }

  async get(id: string): Promise<VideoPublication> {
    return this.toView(await this.findOrFail(id))
  }

  async trend(id: string): Promise<VideoPublicationTrend> {
    await this.findOrFail(id)
    const snapshots = await this.snapshotRepository.find({
      where: { publicationId: id },
      order: { capturedAt: 'DESC' },
      take: VIDEO_PUBLICATION_MAX_TREND_POINTS,
    })
    return { publicationId: id, points: snapshots.reverse().map(toMetricPoint) }
  }

  /** 同步已发布记录的数据；指定的 id 中不是已发布状态的直接忽略 */
  async syncMetrics(
    input: SyncVideoPublicationMetricsRequest,
  ): Promise<SyncVideoPublicationMetricsResult> {
    const where: FindOptionsWhere<VideoPublicationEntity> = {
      status: VideoPublicationStatus.PUBLISHED,
    }
    if (input.ids) where.id = In(input.ids)
    const now = new Date()
    const targets = (await this.publicationRepository.find({ where })).filter(
      row =>
        !input.staleOnly ||
        isMetricsStale(row.metricsUpdatedAt, now, VIDEO_PUBLICATION_STALE_MINUTES),
    )

    let synced = 0
    let failed = 0
    for (let i = 0; i < targets.length; i += SYNC_CONCURRENCY) {
      const results = await Promise.allSettled(
        targets.slice(i, i + SYNC_CONCURRENCY).map(row => this.metricsService.capture(row)),
      )
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          if (result.value) synced += 1
          return
        }
        failed += 1
        this.logger.warn({
          msg: '同步发布数据失败',
          publicationId: targets[i + index]?.id,
          reason: toErrorMessage(result.reason),
        })
      })
    }
    this.logger.log({ msg: '已同步发布数据', synced, failed, staleOnly: input.staleOnly })
    return { synced, failed }
  }

  private async findOrFail(id: string): Promise<VideoPublicationEntity> {
    const publication = await this.publicationRepository.findOne({ where: { id } })
    if (!publication) throw BusinessException.notFound('发布记录', id)
    return publication
  }

  private async toView(publication: VideoPublicationEntity): Promise<VideoPublication> {
    return toVideoPublicationView(publication, await this.runtimeOf(publication))
  }

  /** 状态显示发布中时，以当前 attempt 对应的队列任务是否还在排队或执行来判断 */
  private async runtimeOf(publication: VideoPublicationEntity): Promise<PublicationRuntime> {
    if (publication.status !== VideoPublicationStatus.PUBLISHING) {
      return { running: false, interrupted: false }
    }
    const state = await this.publishQueue.getJobState(
      publishJobId(publication.id, publication.attempt),
    )
    const running = LIVE_JOB_STATES.has(state)
    return { running, interrupted: !running }
  }

  private async canResubmit(publication: VideoPublicationEntity): Promise<boolean> {
    if (publication.status === VideoPublicationStatus.FAILED) return true
    if (publication.status !== VideoPublicationStatus.PUBLISHING) return false
    return (await this.runtimeOf(publication)).interrupted
  }

  /** 返回 null 表示并发请求已创建了同一投放位置的记录 */
  private async insertPublication(
    render: VideoRenderEntity,
    generation: VideoGenerationEntity | null,
    placement: PublishPlacement,
    content: PublishContent,
  ): Promise<VideoPublicationEntity | null> {
    const profile = findPublishPlacement(placement)
    if (!profile) throw new Error(`未知的投放位置：${placement}`)
    const publication = this.publicationRepository.create({
      renderId: render.id,
      generationId: render.generationId,
      title: render.title,
      platform: profile.platformId,
      placement,
      market: generation?.market ?? 'global',
      caption: content.caption,
      hashtags: content.hashtags,
      durationSec: generation?.durationSec ?? null,
      status: VideoPublicationStatus.PUBLISHING,
      error: null,
      publisherEngine: null,
      externalId: null,
      externalUrl: null,
      publishedAt: null,
      metrics: null,
      views: 0,
      engagementRate: 0,
      metricsUpdatedAt: null,
      attempt: 0,
    })
    try {
      return await this.publicationRepository.save(publication)
    } catch (error) {
      if (isUniqueViolation(error)) return null
      throw error
    }
  }

  private async submit(
    current: VideoPublicationEntity,
    patch: Partial<Pick<VideoPublicationEntity, 'caption' | 'hashtags' | 'title'>>,
  ): Promise<void> {
    const publicationId = current.id
    const attempt = current.attempt + 1
    const result = await this.publicationRepository.update(
      { id: publicationId, attempt: current.attempt },
      { ...patch, status: VideoPublicationStatus.PUBLISHING, attempt, error: null },
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该发布记录已被其他请求提交，请刷新后重试')
    }

    const jobId = publishJobId(publicationId, attempt)
    try {
      await this.publishQueue.add(
        JobName.PUBLICATION_PUBLISH,
        workspaceJob({ publicationId, attempt }),
        { ...DEFAULT_JOB_OPTIONS, jobId },
      )
    } catch (error) {
      await this.publicationRepository.update(
        { id: publicationId, attempt, status: VideoPublicationStatus.PUBLISHING },
        { status: VideoPublicationStatus.FAILED, error: toErrorMessage(error, '下发任务失败：') },
      )
      throw error
    }
    this.logger.log({ msg: '已提交发布任务', publicationId, attempt, jobId })
  }
}
