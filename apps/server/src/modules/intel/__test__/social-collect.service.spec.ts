/**
 * @file 爆款内容采集服务测试
 * @description 验证按批次的关键词、Hashtag、版位、市场与语言（及关联的行业采集配置名称）调用 Agent（幂等键 <批次 id>-social），写入新内容（记录配置、版位、市场与语言）并记录批次的内容 id，已采集过的内容只合并非空的新数据（页面核对的数据依据不被搜索摘录降级），重试时上一次写入的内容仍计入本批次，没有内容时直接完成，以及结果不合格、没有版位或没有关键词时判定为不可重试。
 */
import { UnrecoverableError } from 'bullmq'
import {
  BotReviewStatus,
  IntelCollectionStatus,
  PublishMarket,
  SocialPlacement,
  SocialVideoSource,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import { SocialCollectService, socialVideoMergePatch } from '../social/social-collect.service'
import type { NormalizedSocialVideo } from '../social/social-normalize'
import { socialCollectionRow, socialConfig, topicRow, videoRow } from './intel.fixtures'

const CREATED_AT = new Date('2026-02-01T00:00:00.000Z')

describe('SocialCollectService', () => {
  let agent: MockAgentAdapter
  let topics: InMemoryRepository<IntelTopicEntity>
  let videos: InMemoryRepository<IntelSocialVideoEntity>
  let collections: InMemoryRepository<IntelCollectionEntity>
  let service: SocialCollectService

  beforeEach(() => {
    agent = new MockAgentAdapter()
    topics = new InMemoryRepository<IntelTopicEntity>()
    videos = new InMemoryRepository<IntelSocialVideoEntity>({}, ['urlKey'])
    collections = new InMemoryRepository<IntelCollectionEntity>()
    service = new SocialCollectService(
      agent,
      topics as never,
      videos as never,
      collections as never,
      socialConfig({ INTEL_SOCIAL_MAX_VIDEOS: 5 }) as never,
    )
  })

  it('调用 Agent 采集并写入内容，批次进入校验并记录内容 id', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    const collection = collections.seed(socialCollectionRow(topic.id))
    const collect = jest.spyOn(agent, 'collectSocialVideos')

    const saved = await service.run(collection)

    expect(collect).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `${collection.id}-social`,
        timeoutMs: 1000,
        prompt: expect.stringContaining('行业：户外储能'),
      }),
    )
    expect(videos.all()).toHaveLength(2)
    expect(
      videos
        .all()
        .map(video => video.placement)
        .sort(),
    ).toEqual([SocialPlacement.TIKTOK_FEED, SocialPlacement.YOUTUBE_SHORTS])
    for (const video of videos.all()) {
      expect(video).toMatchObject({
        firstCollectionId: collection.id,
        topicId: topic.id,
        market: PublishMarket.US,
        language: 'en',
      })
      expect(video.contentTags.length).toBeGreaterThanOrEqual(10)
    }
    expect(saved).toMatchObject({
      status: IntelCollectionStatus.REVIEWING,
      reviewStatus: BotReviewStatus.PENDING,
      reviewAttempt: 1,
      engine: 'mock',
      itemCount: 2,
      newItemCount: 2,
    })
    expect(saved.videoIds.sort()).toEqual(
      videos
        .all()
        .map(video => video.id)
        .sort(),
    )
  })

  it('已采集过的内容计入批次但不算新内容，并合并新数据；重试时已写入的内容仍算新内容', async () => {
    const first = collections.seed(socialCollectionRow(null, { createdAt: CREATED_AT }))
    await service.run(first)
    // 同样的采集要求与参考时间得到同样的内容
    const second = collections.seed(socialCollectionRow(null, { createdAt: CREATED_AT }))
    const again = await service.run(second)
    expect(again).toMatchObject({ itemCount: 2, newItemCount: 0 })
    expect(videos.all()).toHaveLength(2)
    expect(videos.all().every(video => video.lastCollectionId === second.id)).toBe(true)

    collections.rows.get(first.id)!.status = IntelCollectionStatus.COLLECTING
    const retried = await service.run(collections.rows.get(first.id)!)
    expect(retried.newItemCount).toBe(2)
  })

  it('Agent 没有返回内容时直接完成批次', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    jest
      .spyOn(agent, 'collectSocialVideos')
      .mockResolvedValue({ output: { videos: [] }, engine: 'agy', durationMs: 1 })

    const saved = await service.run(collection)
    expect(saved).toMatchObject({ status: IntelCollectionStatus.COMPLETED, itemCount: 0 })
    expect(saved.reviewAttempt).toBe(0)
  })

  it('结果全部不合格、没有版位或没有关键词时抛出不可重试错误', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    jest.spyOn(agent, 'collectSocialVideos').mockResolvedValue({
      output: { videos: [{ placement: 'tiktok-feed', url: 'https://fake.example' }] },
      engine: 'agy',
      durationMs: 1,
    })
    await expect(service.run(collection)).rejects.toBeInstanceOf(UnrecoverableError)

    const noPlacement = collections.seed(socialCollectionRow(null, { placements: [] }))
    await expect(service.run(noPlacement)).rejects.toBeInstanceOf(UnrecoverableError)
    const noKeyword = collections.seed(socialCollectionRow(null, { keywords: [], hashtags: [] }))
    await expect(service.run(noKeyword)).rejects.toBeInstanceOf(UnrecoverableError)
  })
})

describe('socialVideoMergePatch', () => {
  it('只用非空的新数据覆盖，总是更新最近采集批次、时间与内容标签', () => {
    const now = new Date('2026-02-01T00:00:00.000Z')
    const video = {
      ...videoRow('t1', 1),
      publishedAt: null,
      accountName: '',
      accountUrl: null,
      description: '',
      durationSec: null,
      hookSummary: '',
      hashtags: [],
      views: 5,
      likes: null,
      comments: 0,
      shares: null,
      sampleComments: [],
      popularityReason: '',
      dataSource: SocialVideoSource.SEARCH,
    } as unknown as NormalizedSocialVideo
    expect(socialVideoMergePatch(video, 'c2', now)).toEqual({
      lastCollectionId: 'c2',
      lastSeenAt: now,
      title: '视频 1',
      contentTags: video.contentTags,
      views: 5,
      comments: 0,
    })
    const checked = { ...video, dataSource: SocialVideoSource.PAGE }
    expect(socialVideoMergePatch(checked, 'c2', now)).toMatchObject({
      dataSource: SocialVideoSource.PAGE,
    })
  })
})
