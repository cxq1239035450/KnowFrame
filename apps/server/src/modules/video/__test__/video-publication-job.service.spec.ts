/**
 * @file 视频发布执行服务测试
 * @description 验证发布任务回写 published 与平台视频 id、链接并写入首次数据快照，过期任务跳过，成片文件缺失转为不可重试错误，模拟平台拒绝时记录失败原因，首次同步失败不影响发布结果，以及处理器只在最终失败时标记 failed。
 */
import { Logger } from '@nestjs/common'
import { type Job, UnrecoverableError } from 'bullmq'
import { VideoPublicationStatus } from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockPublisherAdapter } from '@integrations/publisher/adapters/mock.adapter'
import type { VideoPublicationSnapshotEntity } from '../entities/video-publication-snapshot.entity'
import type { VideoPublicationEntity } from '../entities/video-publication.entity'
import type { VideoRenderEntity } from '../entities/video-render.entity'
import { VideoPublicationJobService } from '../publish/video-publication-job.service'
import { VideoPublicationMetricsService } from '../publish/video-publication-metrics.service'
import { VideoPublicationProcessor } from '../publish/video-publication.processor'
import type { PublishJobData } from '../publish/video-publication.jobs'
import { InMemoryRepository, MP4_BYTES } from './video-studio.fakes'

describe('VideoPublicationJobService', () => {
  let publications: InMemoryRepository<VideoPublicationEntity>
  let snapshots: InMemoryRepository<VideoPublicationSnapshotEntity>
  let renders: InMemoryRepository<VideoRenderEntity>
  let files: Map<string, Buffer>
  let publisher: MockPublisherAdapter
  let service: VideoPublicationJobService
  let publication: VideoPublicationEntity

  const build = (failureRate: number): void => {
    publisher = new MockPublisherAdapter({ delayMs: 0, failureRate })
    service = new VideoPublicationJobService(
      publications as never,
      renders as never,
      publisher,
      {
        get: async (key: string) => files.get(key) ?? null,
        put: jest.fn(),
        putFile: jest.fn(),
        stat: jest.fn(),
        getStream: jest.fn(),
      },
      new VideoPublicationMetricsService(publications as never, snapshots as never, publisher),
    )
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    publications = new InMemoryRepository<VideoPublicationEntity>()
    snapshots = new InMemoryRepository<VideoPublicationSnapshotEntity>()
    renders = new InMemoryRepository<VideoRenderEntity>()
    files = new Map([['renders/r.mp4', MP4_BYTES]])
    const render = renders.seed({ storageKey: 'renders/r.mp4', contentType: 'video/mp4' })
    publication = publications.seed({
      renderId: render.id,
      generationId: null,
      title: '阀门',
      platform: 'youtube',
      placement: 'youtube-shorts',
      market: 'us',
      caption: 'caption',
      hashtags: ['#valve'],
      durationSec: 20,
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
      attempt: 2,
    })
    build(0)
  })

  afterEach(() => jest.restoreAllMocks())

  const data = (): PublishJobData => ({ publicationId: publication.id, attempt: 2 })
  const jobId = (): string => `${publication.id}-publish-2`

  it('发布成功：回写平台视频 id 与链接，并写入首次数据快照', async () => {
    await expect(service.run(data(), jobId())).resolves.toEqual({
      publicationId: publication.id,
      skipped: false,
    })
    const row = publications.rows.get(publication.id)!
    expect(row).toMatchObject({
      status: VideoPublicationStatus.PUBLISHED,
      publisherEngine: 'mock',
      externalId: expect.stringMatching(/^mock-/),
      externalUrl: expect.stringMatching(/^https:\/\/www\.youtube\.com\/shorts\//),
      error: null,
    })
    expect(row.publishedAt).toBeInstanceOf(Date)
    expect(row.metricsUpdatedAt).toBeInstanceOf(Date)
    expect([...snapshots.rows.values()]).toEqual([
      expect.objectContaining({ publicationId: publication.id, metrics: row.metrics }),
    ])
  })

  it('同一幂等键重复执行得到相同的平台视频 id', async () => {
    const spy = jest.spyOn(publisher, 'publish')
    await service.run(data(), jobId())
    const first = await spy.mock.results[0]!.value
    const again = await publisher.publish(spy.mock.calls[0]![0])
    expect(again.externalId).toBe(first.externalId)
    expect(spy.mock.calls[0]![0]).toMatchObject({
      idempotencyKey: jobId(),
      video: { bytes: MP4_BYTES, contentType: 'video/mp4' },
      caption: 'caption',
      hashtags: ['#valve'],
    })
  })

  it('attempt 或状态不一致的过期任务直接跳过', async () => {
    await expect(service.run({ ...data(), attempt: 1 }, 'old')).resolves.toMatchObject({
      skipped: true,
    })
    expect(publications.rows.get(publication.id)?.status).toBe(VideoPublicationStatus.PUBLISHING)
  })

  it('成片文件缺失时抛出不可重试错误', async () => {
    files.clear()
    await expect(service.run(data(), jobId())).rejects.toBeInstanceOf(UnrecoverableError)
  })

  it('平台拒绝时抛出不可重试错误，markFailed 记录失败原因', async () => {
    build(1)
    const error = await service.run(data(), jobId()).catch((e: unknown) => e)
    expect(error).toMatchObject({ name: 'IntegrationError', retryable: false })
    await service.markFailed(data(), error)
    expect(publications.rows.get(publication.id)).toMatchObject({
      status: VideoPublicationStatus.FAILED,
      error: expect.stringContaining('模拟失败'),
    })
  })

  it('首次同步数据失败不影响发布结果', async () => {
    jest.spyOn(publisher, 'fetchMetrics').mockRejectedValueOnce(new Error('timeout'))
    await service.run(data(), jobId())
    expect(publications.rows.get(publication.id)).toMatchObject({
      status: VideoPublicationStatus.PUBLISHED,
      metrics: null,
    })
    expect(snapshots.rows.size).toBe(0)
  })
})

describe('VideoPublicationProcessor', () => {
  const job = (attemptsMade: number) =>
    ({
      id: 'p-publish-1',
      name: JobName.PUBLICATION_PUBLISH,
      data: { workspaceId: '00000000-0000-4000-8000-000000000001', publicationId: 'p', attempt: 1 },
      attemptsMade,
      opts: { attempts: 3 },
    }) as unknown as Job<PublishJobData>

  it('只在重试耗尽或不可重试时标记 failed', async () => {
    const markFailed = jest.fn()
    const processor = new VideoPublicationProcessor({ markFailed } as never)
    await processor.onFailed(job(1), new Error('network'))
    expect(markFailed).not.toHaveBeenCalled()
    await processor.onFailed(job(1), new UnrecoverableError('rejected'))
    await processor.onFailed(job(3), new Error('network'))
    expect(markFailed).toHaveBeenCalledTimes(2)
  })
})
