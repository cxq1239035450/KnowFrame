/**
 * @file 发布数据同步服务
 * @description 向发布能力读取一条已发布记录的最新累计数据，补上互动率后回写到发布记录（只更新仍为已发布状态的记录），并追加一条数据快照供趋势图使用。回写带上次同步时间做条件更新：并发或间隔过短的同步只有一次写入快照，其余直接返回已是最新的数据。API 进程（手动 / 自动刷新）与 worker（发布成功后的首次同步）各自提供实例。
 */
import { Inject, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { IsNull, LessThanOrEqual, Repository } from 'typeorm'
import { type VideoPublicationMetrics, VideoPublicationStatus } from '@knowframe/shared'
import { PUBLISHER_PORT, type PublisherPort } from '@integrations/publisher/publisher.port'
import { VideoPublicationSnapshotEntity } from '../entities/video-publication-snapshot.entity'
import { VideoPublicationEntity } from '../entities/video-publication.entity'
import { toPublicationMetrics } from './publication-metrics'

/** 同一条记录两次写入快照的最小间隔，避免并发或连点的同步在趋势里留下重复的点 */
const MIN_CAPTURE_GAP_MS = 2_000

@Injectable()
export class VideoPublicationMetricsService {
  constructor(
    @InjectRepository(VideoPublicationEntity)
    private readonly publicationRepository: Repository<VideoPublicationEntity>,
    @InjectRepository(VideoPublicationSnapshotEntity)
    private readonly snapshotRepository: Repository<VideoPublicationSnapshotEntity>,
    @Inject(PUBLISHER_PORT) private readonly publisher: PublisherPort,
  ) {}

  /** 返回同步到的数据；被并发的同步抢先时返回记录上已是最新的数据、不写快照；记录不再是已发布状态时返回 null */
  async capture(publication: VideoPublicationEntity): Promise<VideoPublicationMetrics | null> {
    if (!publication.externalId || !publication.publishedAt) {
      throw new Error(`发布记录尚未发布成功：${publication.id}`)
    }
    const metrics = toPublicationMetrics(
      await this.publisher.fetchMetrics({
        platform: publication.platform,
        placement: publication.placement,
        externalId: publication.externalId,
        publishedAt: publication.publishedAt,
        durationSec: publication.durationSec,
      }),
    )
    const capturedAt = new Date()
    const update = await this.publicationRepository.update(
      {
        id: publication.id,
        status: VideoPublicationStatus.PUBLISHED,
        metricsUpdatedAt: publication.metricsUpdatedAt
          ? LessThanOrEqual(new Date(capturedAt.getTime() - MIN_CAPTURE_GAP_MS))
          : IsNull(),
      },
      {
        metrics,
        views: metrics.views,
        engagementRate: metrics.engagementRate,
        metricsUpdatedAt: capturedAt,
      },
    )
    if (!update.affected) {
      const current = await this.publicationRepository.findOne({ where: { id: publication.id } })
      if (current?.status !== VideoPublicationStatus.PUBLISHED) return null
      return current.metrics ?? metrics
    }
    await this.snapshotRepository.insert({ publicationId: publication.id, capturedAt, metrics })
    return metrics
  }
}
