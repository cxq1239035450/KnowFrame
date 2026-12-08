/**
 * @file 视频发布服务测试
 * @description 验证一次提交多个投放位置（文案默认取生成任务、平台由投放位置推导、确定性 jobId）、已发布或发布中的保持不变而失败或中断的重新发布、成片不存在与投递失败、重新发布的前置条件、列表筛选排序与汇总，以及数据同步（只同步已发布记录、按 id 与过期筛选、写入趋势快照、单条失败只计数、并发或间隔过短的同步只写一个快照）。
 */
import { Logger } from '@nestjs/common'
import { type VideoPublicationMetrics, VideoPublicationStatus } from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { MockPublisherAdapter } from '@integrations/publisher/adapters/mock.adapter'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoPublicationSnapshotEntity } from '../entities/video-publication-snapshot.entity'
import type { VideoPublicationEntity } from '../entities/video-publication.entity'
import type { VideoRenderEntity } from '../entities/video-render.entity'
import { toPublicationMetrics } from '../publish/publication-metrics'
import { VideoPublicationMetricsService } from '../publish/video-publication-metrics.service'
import { VideoPublicationService } from '../publish/video-publication.service'
import { FakeQueue, InMemoryRepository } from './video-studio.fakes'

const statusOf = (promise: Promise<unknown>): Promise<number> =>
  promise.then(
    () => 0,
    (error: unknown) => (error instanceof BusinessException ? error.getStatus() : -1),
  )

const metricsOf = (views: number): VideoPublicationMetrics =>
  toPublicationMetrics({
    views,
    likes: Math.floor(views / 10),
    comments: 0,
    shares: 0,
    saves: 0,
    followersGained: 0,
    avgWatchSec: 5,
    completionRate: 0.3,
  })

describe('VideoPublicationService', () => {
  let publications: InMemoryRepository<VideoPublicationEntity>
  let snapshots: InMemoryRepository<VideoPublicationSnapshotEntity>
  let renders: InMemoryRepository<VideoRenderEntity>
  let generations: InMemoryRepository<VideoGenerationEntity>
  let queue: FakeQueue
  let publisher: MockPublisherAdapter
  let service: VideoPublicationService
  let generated: VideoRenderEntity
  let uploaded: VideoRenderEntity

  const publishedRow = (patch: Partial<VideoPublicationEntity> = {}): VideoPublicationEntity =>
    publications.seed({
      renderId: generated.id,
      generationId: null,
      title: 't',
      platform: 'tiktok',
      placement: 'tiktok-feed',
      market: 'us',
      caption: 'c',
      hashtags: [],
      durationSec: 20,
      status: VideoPublicationStatus.PUBLISHED,
      error: null,
      publisherEngine: 'mock',
      externalId: 'mock-1',
      externalUrl: 'https://www.tiktok.com/@a/video/1',
      publishedAt: new Date(Date.now() - 3 * 3_600_000),
      metrics: null,
      views: 0,
      engagementRate: 0,
      metricsUpdatedAt: null,
      attempt: 1,
      ...patch,
    })

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    publications = new InMemoryRepository<VideoPublicationEntity>()
    snapshots = new InMemoryRepository<VideoPublicationSnapshotEntity>()
    renders = new InMemoryRepository<VideoRenderEntity>()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    queue = new FakeQueue()
    publisher = new MockPublisherAdapter({ delayMs: 0, failureRate: 0 })
    service = new VideoPublicationService(
      publications as never,
      snapshots as never,
      renders as never,
      generations as never,
      queue as never,
      new VideoPublicationMetricsService(publications as never, snapshots as never, publisher),
    )
    const generation = generations.seed({
      market: 'us',
      durationSec: 20,
      publishCopy: '生成的文案',
      hashtags: ['#valve', '#industry'],
    })
    generated = renders.seed({ generationId: generation.id, title: '阀门', storageKey: 'k' })
    uploaded = renders.seed({ generationId: null, title: null, storageKey: 'u' })
  })

  afterEach(() => jest.restoreAllMocks())

  it('一次提交多个投放位置：每个位置一条记录，文案默认取生成任务，投递确定性 jobId', async () => {
    const result = await service.create({
      renderId: generated.id,
      placements: ['tiktok-feed', 'youtube-shorts'],
    })

    expect(result.submitted).toEqual(['tiktok-feed', 'youtube-shorts'])
    expect(result.existing).toEqual([])
    expect(result.items).toHaveLength(2)
    expect(result.items[1]).toMatchObject({
      renderId: generated.id,
      platform: 'youtube',
      placement: 'youtube-shorts',
      market: 'us',
      title: '阀门',
      caption: '生成的文案',
      hashtags: ['#valve', '#industry'],
      status: VideoPublicationStatus.PUBLISHING,
      attempt: 1,
      running: true,
      interrupted: false,
      metrics: null,
    })
    expect(queue.jobs).toEqual(
      result.items.map(item => ({
        name: JobName.PUBLICATION_PUBLISH,
        data: { publicationId: item.id, attempt: 1 },
        opts: expect.objectContaining({ jobId: `${item.id}-publish-1` }),
      })),
    )
  })

  it('上传的成片：市场为 global，可自定义文案与 Hashtag', async () => {
    const { items } = await service.create({
      renderId: uploaded.id,
      placements: ['instagram-reels'],
      caption: '自定义',
      hashtags: ['#a'],
    })
    expect(items[0]).toMatchObject({
      generationId: null,
      market: 'global',
      caption: '自定义',
      hashtags: ['#a'],
    })
    expect(publications.rows.get(items[0]!.id)?.durationSec).toBeNull()
  })

  it('已发布或发布中的投放位置保持不变，失败或中断的在原记录上重新发布', async () => {
    const first = await service.create({
      renderId: generated.id,
      placements: ['tiktok-feed', 'youtube-shorts', 'facebook-reels'],
    })
    const [feed, shorts, reels] = first.items
    publications.rows.get(feed!.id)!.status = VideoPublicationStatus.PUBLISHED
    Object.assign(publications.rows.get(shorts!.id)!, {
      status: VideoPublicationStatus.FAILED,
      error: '平台审核未通过',
    })
    queue.states.set(`${reels!.id}-publish-1`, 'failed')

    const again = await service.create({
      renderId: generated.id,
      placements: ['tiktok-feed', 'youtube-shorts', 'facebook-reels', 'instagram-reels'],
      caption: '新文案',
    })

    expect(again.existing).toEqual(['tiktok-feed'])
    expect(again.submitted).toEqual(['youtube-shorts', 'facebook-reels', 'instagram-reels'])
    expect(publications.rows.size).toBe(4)
    expect(publications.rows.get(shorts!.id)).toMatchObject({
      status: VideoPublicationStatus.PUBLISHING,
      attempt: 2,
      error: null,
      caption: '新文案',
    })
    expect(publications.rows.get(reels!.id)?.attempt).toBe(2)
    expect(publications.rows.get(feed!.id)).toMatchObject({ attempt: 1, caption: '生成的文案' })

    const runningAgain = await service.create({
      renderId: generated.id,
      placements: ['youtube-shorts'],
    })
    expect(runningAgain).toMatchObject({ submitted: [], existing: ['youtube-shorts'] })
  })

  it('成片不存在返回 404；投递失败时标记 failed 并抛出', async () => {
    await expect(
      statusOf(
        service.create({
          renderId: '00000000-0000-4000-8000-000000000000',
          placements: ['tiktok-feed'],
        }),
      ),
    ).resolves.toBe(404)

    queue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(
      service.create({ renderId: generated.id, placements: ['tiktok-feed'] }),
    ).rejects.toThrow('redis down')
    expect([...publications.rows.values()][0]).toMatchObject({
      status: VideoPublicationStatus.FAILED,
      attempt: 1,
      error: '下发任务失败：redis down',
    })
  })

  it('重新发布：已发布或发布中返回 409，失败的可以重新发布', async () => {
    const published = publishedRow()
    await expect(statusOf(service.retry(published.id))).resolves.toBe(409)

    const { items } = await service.create({
      renderId: generated.id,
      placements: ['youtube-shorts'],
    })
    await expect(statusOf(service.retry(items[0]!.id))).resolves.toBe(409)

    publications.rows.get(items[0]!.id)!.status = VideoPublicationStatus.FAILED
    await expect(service.retry(items[0]!.id)).resolves.toMatchObject({
      status: VideoPublicationStatus.PUBLISHING,
      attempt: 2,
      running: true,
    })
    await expect(statusOf(service.retry('missing'))).resolves.toBe(404)
  })

  it('列表按筛选条件与播放量排序，汇总与列表使用相同筛选', async () => {
    publishedRow({ placement: 'tiktok-feed', views: 100, metrics: metricsOf(100) })
    publishedRow({ placement: 'tiktok-stories', views: 900, metrics: metricsOf(900) })
    publishedRow({
      platform: 'youtube',
      placement: 'youtube-shorts',
      views: 500,
      metrics: metricsOf(500),
    })
    publishedRow({ placement: 'facebook-reels', platform: 'facebook', status: 'failed' })

    const byViews = await service.list({ page: 1, pageSize: 10, sort: 'views' })
    expect(byViews.items.map(item => item.metrics?.views ?? null)).toEqual([900, 500, 100, null])
    const tiktok = await service.list({ page: 1, pageSize: 10, sort: 'recent', platform: 'tiktok' })
    expect(tiktok.items.map(item => item.placement)).toEqual(['tiktok-stories', 'tiktok-feed'])

    await expect(service.stats({ platform: 'tiktok' })).resolves.toMatchObject({
      total: 2,
      published: 2,
      views: 1000,
    })
    await expect(service.stats({})).resolves.toMatchObject({ total: 4, failed: 1, views: 1500 })
  })

  it('同步数据：只同步已发布记录，可按 id 与过期筛选，写入趋势快照', async () => {
    const a = publishedRow()
    const b = publishedRow({ placement: 'youtube-shorts', platform: 'youtube' })
    const fresh = publishedRow({
      placement: 'tiktok-stories',
      metricsUpdatedAt: new Date(),
      metrics: metricsOf(1),
    })
    publishedRow({ placement: 'facebook-reels', status: VideoPublicationStatus.FAILED })

    await expect(service.syncMetrics({ ids: [a.id], staleOnly: false })).resolves.toEqual({
      synced: 1,
      failed: 0,
    })
    const row = publications.rows.get(a.id)!
    expect(row.metrics?.views).toBeGreaterThan(0)
    expect(row.views).toBe(row.metrics?.views)
    expect(row.engagementRate).toBe(row.metrics?.engagementRate)
    expect(row.metricsUpdatedAt).toBeInstanceOf(Date)

    await expect(service.syncMetrics({ staleOnly: true })).resolves.toEqual({
      synced: 1,
      failed: 0,
    })
    expect(publications.rows.get(b.id)?.metricsUpdatedAt).toBeInstanceOf(Date)
    expect(snapshots.rows.size).toBe(2)

    jest.spyOn(publisher, 'fetchMetrics').mockRejectedValueOnce(new Error('timeout'))
    await expect(service.syncMetrics({ staleOnly: false })).resolves.toEqual({
      synced: 2,
      failed: 1,
    })
    expect(publications.rows.get(fresh.id)).toBeDefined()

    const trend = await service.trend(a.id)
    expect(trend.publicationId).toBe(a.id)
    const times = trend.points.map(point => point.capturedAt)
    expect(times).toEqual([...times].sort())
  })

  it('并发或间隔过短的同步只写一个快照，都按已同步计数', async () => {
    const a = publishedRow()
    await expect(
      Promise.all([
        service.syncMetrics({ ids: [a.id], staleOnly: false }),
        service.syncMetrics({ staleOnly: true }),
      ]),
    ).resolves.toEqual([
      { synced: 1, failed: 0 },
      { synced: 1, failed: 0 },
    ])
    expect(snapshots.rows.size).toBe(1)

    await expect(service.syncMetrics({ ids: [a.id], staleOnly: false })).resolves.toEqual({
      synced: 1,
      failed: 0,
    })
    expect(snapshots.rows.size).toBe(1)

    publications.rows.get(a.id)!.metricsUpdatedAt = new Date(Date.now() - 60_000)
    await service.syncMetrics({ ids: [a.id], staleOnly: false })
    expect(snapshots.rows.size).toBe(2)
  })
})
