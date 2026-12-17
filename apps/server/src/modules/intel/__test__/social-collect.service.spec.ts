/**
 * @file 爆款内容采集服务测试
 * @description 验证按批次的关键词、Hashtag、版位、市场与语言（及关联的行业采集配置名称）调用 Agent（幂等键 <批次 id>-social；配置在批次执行前被删除时仍使用原名称），写入新内容（记录配置、版位、市场与语言）并记录批次的内容 id，已采集过的内容只合并非空的新数据（页面核对的数据依据不被搜索摘录降级），重试时上一次写入的内容仍计入本批次，按检索策略在提示词中附上同一配置这些版位上批次创建前首次采集的链接、轮换的搜索角度与画像扩充搜索词（全部关闭时不附），Agent 边采边交的内容立即写入并记到采集中的批次上（中途与最终结果合计不超过单批上限）、中途失败时按已写入内容结束采集，推进了批次状态且有首次采集到的内容时发布 intel.social.collected 事件（带新内容 id 与补充维度），没有内容时直接完成，以及结果不合格、没有版位或没有关键词时判定为不可重试。验证完整与中断采集的产出反馈。
 */
import { EventEmitter2 } from '@nestjs/event-emitter'
import { UnrecoverableError } from 'bullmq'
import {
  AgentFeedbackKind,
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
import { IntelEvent, type IntelSocialCollectedEvent } from '../intel.events'
import { SocialCollectService, socialVideoMergePatch } from '../social/social-collect.service'
import type { NormalizedSocialVideo } from '../social/social-normalize'
import { socialCollectionRow, socialConfig, topicRow, videoRow } from './intel.fixtures'

const CREATED_AT = new Date('2026-02-01T00:00:00.000Z')

const enterpriseProfiles: {
  resolveContentForPrompt: jest.Mock
  resolveContentOrNull: jest.Mock
} = {
  resolveContentForPrompt: jest.fn(async () => null),
  resolveContentOrNull: jest.fn(async () => null),
}

const PROFILE_ID = '00000000-0000-4000-8000-000000000001'

/** 最小可用的企业画像内容，验证画像要点进入提示词与排除过滤 */
const profileContent = (overrides: Record<string, unknown> = {}) => ({
  name: 'DQSV',
  summary: '工业阀门制造商',
  industry: '工业阀门制造',
  products: [{ name: '单座控制阀', category: '控制阀', description: '' }],
  applications: ['油气'],
  targetCustomers: ['EPC 采购'],
  sellingPoints: ['按项目选型'],
  markets: ['全球'],
  keywords: ['control valve'],
  hashtags: ['#valve'],
  wantedContent: ['工厂生产与测试'],
  excludedContent: ['家装水管 DIY'],
  confidence: 'high',
  evidence: [],
  ...overrides,
})

describe('SocialCollectService', () => {
  let agent: MockAgentAdapter
  let topics: InMemoryRepository<IntelTopicEntity>
  let videos: InMemoryRepository<IntelSocialVideoEntity>
  let collections: InMemoryRepository<IntelCollectionEntity>
  let service: SocialCollectService
  const feedback = jest.fn()
  let collected: IntelSocialCollectedEvent[]

  beforeEach(() => {
    feedback.mockClear()
    enterpriseProfiles.resolveContentForPrompt.mockReset().mockResolvedValue(null)
    enterpriseProfiles.resolveContentOrNull.mockReset().mockResolvedValue(null)
    collected = []
    const events = new EventEmitter2()
    events.on(IntelEvent.SOCIAL_COLLECTED, (event: IntelSocialCollectedEvent) =>
      collected.push(event),
    )
    agent = new MockAgentAdapter()
    topics = new InMemoryRepository<IntelTopicEntity>()
    videos = new InMemoryRepository<IntelSocialVideoEntity>({}, ['urlKey'])
    collections = new InMemoryRepository<IntelCollectionEntity>()
    service = new SocialCollectService(
      agent,
      topics as never,
      videos as never,
      collections as never,
      events,
      socialConfig({ INTEL_SOCIAL_MAX_VIDEOS: 5 }) as never,
      enterpriseProfiles as never,
      { feedback } as never,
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
    expect(collected).toHaveLength(1)
    expect(collected[0]).toMatchObject({
      collectionId: collection.id,
      analysisAspects: collection.analysisAspects,
    })
    expect(collected[0]!.newVideoIds.sort()).toEqual([...saved.videoIds].sort())
  })

  it('配置在批次执行前被删除时，提示词仍使用原行业名称', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    const collection = collections.seed(socialCollectionRow(topic.id))
    await topics.softDelete({ id: topic.id })
    const collect = jest.spyOn(agent, 'collectSocialVideos')

    await service.run(collection)

    expect(collect).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: expect.stringContaining('行业：户外储能') }),
    )
  })

  it('结合企业画像：提示词带画像要点，命中“不想要的内容”的内容被确定性丢弃', async () => {
    // mock Agent 为每个版位生成一条内容，描述中带版位名；排除 tiktok-feed 后只剩 youtube-shorts
    enterpriseProfiles.resolveContentOrNull.mockResolvedValue(
      profileContent({ excludedContent: ['tiktok-feed'] }),
    )
    const collection = collections.seed(socialCollectionRow(null, { profileId: PROFILE_ID }))
    const collect = jest.spyOn(agent, 'collectSocialVideos')

    const saved = await service.run(collection)

    expect(enterpriseProfiles.resolveContentOrNull).toHaveBeenCalledWith(PROFILE_ID)
    expect(collect).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: expect.stringContaining('<企业画像>') }),
    )
    expect(videos.all().map(video => video.placement)).toEqual([SocialPlacement.YOUTUBE_SHORTS])
    expect(saved).toMatchObject({ itemCount: 1, newItemCount: 1 })
  })

  it('检索策略：排除同一配置在这些版位上、批次创建前首次采集的内容，轮换搜索角度，用画像扩充搜索词', async () => {
    enterpriseProfiles.resolveContentOrNull.mockResolvedValue(profileContent())
    const topic = topics.seed(topicRow('户外储能'))
    const before = new Date('2026-01-15T00:00:00.000Z')
    videos.seed(videoRow(topic.id, 1, { firstSeenAt: before }))
    videos.seed(
      videoRow(topic.id, 2, {
        placement: SocialPlacement.YOUTUBE_SHORTS,
        url: 'https://www.youtube.com/shorts/seen2',
        firstSeenAt: before,
      }),
    )
    // 其他配置、未要求的版位、批次创建之后首次采集的内容不排除
    videos.seed(videoRow('other-topic', 3, { firstSeenAt: before }))
    videos.seed(
      videoRow(topic.id, 4, {
        placement: SocialPlacement.INSTAGRAM_REELS,
        url: 'https://www.instagram.com/reel/seen4',
        firstSeenAt: before,
      }),
    )
    videos.seed(videoRow(topic.id, 5, { firstSeenAt: new Date('2026-02-02T00:00:00.000Z') }))
    const collection = collections.seed(socialCollectionRow(topic.id, { createdAt: CREATED_AT }))
    const collect = jest.spyOn(agent, 'collectSocialVideos')

    await service.run(collection)

    const prompt = (collect.mock.calls[0]![0] as { prompt: string }).prompt
    expect(prompt).toContain('下面 2 条内容此前已经采集过')
    expect(prompt).toContain('- https://www.tiktok.com/@brand/video/1')
    expect(prompt).toContain('- https://www.youtube.com/shorts/seen2')
    for (const url of [
      'https://www.tiktok.com/@brand/video/3',
      'https://www.instagram.com/reel/seen4',
      'https://www.tiktok.com/@brand/video/5',
    ]) {
      expect(prompt).not.toContain(url)
    }
    expect(prompt).toContain('本批次优先从下面这些角度组织搜索词')
    expect(prompt).toContain('画像扩充搜索词：单座控制阀、控制阀、油气、control valve、valve')
  })

  it('检索策略全部关闭时提示词不带已采集链接、搜索角度与画像扩充搜索词', async () => {
    enterpriseProfiles.resolveContentOrNull.mockResolvedValue(profileContent())
    const topic = topics.seed(topicRow('户外储能'))
    videos.seed(videoRow(topic.id, 1, { firstSeenAt: new Date('2026-01-15T00:00:00.000Z') }))
    const collection = collections.seed(
      socialCollectionRow(topic.id, { createdAt: CREATED_AT, searchStrategies: [] }),
    )
    const collect = jest.spyOn(agent, 'collectSocialVideos')

    await service.run(collection)

    const prompt = (collect.mock.calls[0]![0] as { prompt: string }).prompt
    expect(prompt).toContain('<企业画像>')
    expect(prompt).not.toContain('已采集过的内容')
    expect(prompt).not.toContain('本批次优先从下面这些角度')
    expect(prompt).not.toContain('画像扩充搜索词')
  })

  it('已采集过的内容计入批次但不算新内容，并合并新数据；重试时已写入的内容仍算新内容', async () => {
    // 关闭检索策略：轮换角度会让不同批次的提示词不同，mock Agent 就不会返回同样的内容
    const scope = { createdAt: CREATED_AT, searchStrategies: [] }
    const first = collections.seed(socialCollectionRow(null, scope))
    await service.run(first)
    // 同样的采集要求与参考时间得到同样的内容
    const second = collections.seed(socialCollectionRow(null, scope))
    const again = await service.run(second)
    expect(again).toMatchObject({ itemCount: 2, newItemCount: 0 })
    // 再次采集到的内容已经发起过拆解，不再发布事件
    expect(collected.map(event => event.collectionId)).toEqual([first.id])
    expect(videos.all()).toHaveLength(2)
    expect(videos.all().every(video => video.lastCollectionId === second.id)).toBe(true)

    collections.rows.get(first.id)!.status = IntelCollectionStatus.COLLECTING
    const retried = await service.run(collections.rows.get(first.id)!)
    expect(retried.newItemCount).toBe(2)
    expect(collected.map(event => event.collectionId)).toEqual([first.id, first.id])
  })

  it('批次已不在采集中（过期的重复执行）时不发布事件', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    collections.rows.get(collection.id)!.status = IntelCollectionStatus.FAILED
    await service.run(collection)
    expect(collected).toEqual([])
    expect(feedback).not.toHaveBeenCalled()
  })

  it('Agent 没有返回内容时直接完成批次', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    jest
      .spyOn(agent, 'collectSocialVideos')
      .mockResolvedValue({ output: { videos: [] }, engine: 'agy', durationMs: 1 })

    const saved = await service.run(collection)
    expect(saved).toMatchObject({ status: IntelCollectionStatus.COMPLETED, itemCount: 0 })
    expect(saved.reviewAttempt).toBe(0)
    expect(collected).toEqual([])
  })

  it('边采边存：Agent 中途交出的内容立即写入并记到采集中的批次上，最终结果合并去重', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    let progress: IntelCollectionEntity | undefined
    jest.spyOn(agent, 'collectSocialVideos').mockImplementation(async input => {
      const { output } = await new MockAgentAdapter().collectSocialVideos(input)
      const [first, second] = output.videos as Record<string, unknown>[]
      await input.onPartialItems?.([first!, { placement: 'tiktok-feed', url: 'https://fake' }])
      progress = { ...collections.rows.get(collection.id)! }
      return { output: { videos: [first, second] }, engine: 'codex', durationMs: 1 }
    })

    const saved = await service.run(collection)

    expect(progress).toMatchObject({
      status: IntelCollectionStatus.COLLECTING,
      itemCount: 1,
      newItemCount: 1,
    })
    expect(progress!.videoIds).toHaveLength(1)
    expect(videos.all()).toHaveLength(2)
    expect(saved).toMatchObject({ status: IntelCollectionStatus.REVIEWING, itemCount: 2 })
    expect(saved.videoIds[0]).toBe(progress!.videoIds[0])
    expect(feedback).toHaveBeenCalledTimes(1)
    expect(feedback).toHaveBeenCalledWith(
      { operation: 'collectSocialVideos', key: `${collection.id}-social` },
      {
        kind: AgentFeedbackKind.OUTPUT,
        eventKey: `output-${collection.id}`,
        metrics: { itemCount: 2, newItemCount: 2, partial: 0 },
      },
    )
  })

  it('中途结果与最终结果合计超过单批上限时，批次只记录前 maxVideos 条', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    jest.spyOn(agent, 'collectSocialVideos').mockImplementation(async input => {
      const { output } = await new MockAgentAdapter().collectSocialVideos(input)
      const tiktok = (output.videos as Record<string, unknown>[]).find(
        video => video.placement === 'tiktok-feed',
      )!
      const clone = (n: number) => ({
        ...tiktok,
        url: `https://www.tiktok.com/@mock/video/${9000 + n}`,
      })
      await input.onPartialItems?.([1, 2, 3].map(clone))
      return { output: { videos: [4, 5, 6].map(clone) }, engine: 'codex', durationMs: 1 }
    })

    const saved = await service.run(collection)

    expect(videos.all()).toHaveLength(6)
    expect(saved).toMatchObject({ status: IntelCollectionStatus.REVIEWING, itemCount: 5 })
    expect(saved.videoIds).toHaveLength(5)
  })

  it('中途失败但已写入内容时按已有内容结束采集并记录原因；没有内容或已离开采集中时不处理', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    jest.spyOn(agent, 'collectSocialVideos').mockImplementation(async input => {
      const { output } = await new MockAgentAdapter().collectSocialVideos(input)
      await input.onPartialItems?.([(output.videos as Record<string, unknown>[])[0]!])
      throw new Error('job stalled more than allowable limit')
    })
    await expect(service.run(collection)).rejects.toThrow('stalled')
    expect(feedback).not.toHaveBeenCalled()

    const completed = await service.completeWithPartial(
      collections.rows.get(collection.id)!,
      'job stalled more than allowable limit',
    )
    expect(completed).toMatchObject({
      status: IntelCollectionStatus.REVIEWING,
      itemCount: 1,
      newItemCount: 1,
      error: expect.stringContaining('已保留中途采到的 1 条内容'),
    })
    expect(collected.map(event => event.collectionId)).toEqual([collection.id])
    expect(await service.completeWithPartial(completed!, 'again')).toBeNull()

    const empty = collections.seed(socialCollectionRow(null))
    expect(await service.completeWithPartial(empty, 'timeout')).toBeNull()
    expect(feedback).toHaveBeenCalledTimes(1)
    expect(feedback).toHaveBeenCalledWith(
      { operation: 'collectSocialVideos', key: `${collection.id}-social` },
      {
        kind: AgentFeedbackKind.OUTPUT,
        eventKey: `output-${collection.id}`,
        metrics: { itemCount: 1, newItemCount: 1, partial: 1 },
      },
    )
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
