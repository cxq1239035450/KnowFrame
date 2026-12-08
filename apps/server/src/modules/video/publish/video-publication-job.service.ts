/**
 * @file 视频发布执行服务
 * @description 执行 video-publish 队列中的发布任务：从存储读出成片 → 调用发布能力（幂等键为 jobId）→ 条件回写 published 与平台视频 id、链接 → 首次同步数据作为趋势起点（失败只记日志）。只处理状态与 attempt 都与任务数据一致的发布记录，过期任务直接跳过；重试耗尽或不可重试的失败由处理器调用 markFailed 记录。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { UnrecoverableError } from 'bullmq'
import { Repository } from 'typeorm'
import { VideoPublicationStatus } from '@knowframe/shared'
import { PUBLISHER_PORT, type PublisherPort } from '@integrations/publisher/publisher.port'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { toErrorMessage } from '@utils/queue-job.util'
import { VideoPublicationEntity } from '../entities/video-publication.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import type { PublishJobData, PublishJobResult } from './video-publication.jobs'
import { VideoPublicationMetricsService } from './video-publication-metrics.service'

@Injectable()
export class VideoPublicationJobService {
  private readonly logger = new Logger(VideoPublicationJobService.name)

  constructor(
    @InjectRepository(VideoPublicationEntity)
    private readonly publicationRepository: Repository<VideoPublicationEntity>,
    @InjectRepository(VideoRenderEntity)
    private readonly renderRepository: Repository<VideoRenderEntity>,
    @Inject(PUBLISHER_PORT) private readonly publisher: PublisherPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly metricsService: VideoPublicationMetricsService,
  ) {}

  async run(data: PublishJobData, jobId: string): Promise<PublishJobResult> {
    const { publicationId, attempt } = data
    const publication = await this.publicationRepository.findOne({ where: { id: publicationId } })
    if (
      publication?.status !== VideoPublicationStatus.PUBLISHING ||
      publication.attempt !== attempt
    ) {
      this.logger.warn({
        msg: '跳过过期的发布任务',
        publicationId,
        attempt,
        currentAttempt: publication?.attempt,
        currentStatus: publication?.status,
      })
      return { publicationId, skipped: true }
    }

    const render = await this.renderRepository.findOne({ where: { id: publication.renderId } })
    if (!render) throw new UnrecoverableError(`成片不存在：${publication.renderId}`)
    const bytes = await this.storage.get(render.storageKey)
    if (!bytes) throw new UnrecoverableError(`成片文件不存在：${render.storageKey}`)

    const result = await this.publisher.publish({
      idempotencyKey: jobId,
      platform: publication.platform,
      placement: publication.placement,
      market: publication.market,
      title: publication.title,
      caption: publication.caption,
      hashtags: publication.hashtags,
      video: { bytes, contentType: render.contentType },
      durationSec: publication.durationSec,
    })
    const update = await this.publicationRepository.update(
      { id: publicationId, status: VideoPublicationStatus.PUBLISHING, attempt },
      {
        status: VideoPublicationStatus.PUBLISHED,
        externalId: result.externalId,
        externalUrl: result.externalUrl,
        publishedAt: result.publishedAt,
        publisherEngine: this.publisher.engine.id,
        error: null,
      },
    )
    this.logger.log({
      msg: '成片发布完成',
      publicationId,
      attempt,
      placement: publication.placement,
      externalId: result.externalId,
      applied: Boolean(update.affected),
    })
    if (update.affected) {
      await this.captureInitialMetrics({
        ...publication,
        status: VideoPublicationStatus.PUBLISHED,
        externalId: result.externalId,
        publishedAt: result.publishedAt,
      })
    }
    return { publicationId, skipped: false }
  }

  async markFailed(data: PublishJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '成片发布失败', ...data, reason: message })
    await this.publicationRepository.update(
      { id: data.publicationId, status: VideoPublicationStatus.PUBLISHING, attempt: data.attempt },
      { status: VideoPublicationStatus.FAILED, error: message },
    )
  }

  /** 发布已经成功，首次同步失败不影响发布结果，之后手动或自动刷新会补上 */
  private async captureInitialMetrics(publication: VideoPublicationEntity): Promise<void> {
    try {
      await this.metricsService.capture(publication)
    } catch (error) {
      this.logger.warn({
        msg: '发布后首次同步数据失败',
        publicationId: publication.id,
        reason: toErrorMessage(error),
      })
    }
  }
}
