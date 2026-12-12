/**
 * @file 爆款规律总结服务测试
 * @description 验证总结任务取批次全部内容（播放量高的在前）交给 Agent（幂等键 <批次 id>-summary-<轮次>）、写入服务端统计的高频内容标签并保存为 completed、提交为 trend 类型的入库候选（沿用来源批次的企业，原企业不可用时跳过提交；来源 intel-social-summary，幂等键带轮次，元数据带行业、版位、市场、语言、采集时间与批次评分表）并累加批次候选数；已完成但未提交时重试只补做提交；过期轮次或不在生成中时跳过；没有内容或结果不可用判定为不可重试；最终失败只标记当前轮次。
 */
import { UnrecoverableError } from 'bullmq'
import {
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  PersonaConfidence,
  SocialPlacement,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import type { TrendSummaryService } from '../summaries/trend-summary.service'
import {
  fakeCandidates,
  fakeEnterpriseOwner,
  socialCollectionRow,
  topicRow,
  OWNER_PROFILE_ID,
  trendSummaryServiceOf,
  videoRow,
} from './intel.fixtures'

describe('TrendSummaryService', () => {
  let collections: InMemoryRepository<IntelCollectionEntity>
  let videos: InMemoryRepository<IntelSocialVideoEntity>
  let topics: InMemoryRepository<IntelTopicEntity>
  let queue: FakeQueue
  let agent: MockAgentAdapter
  let candidates: ReturnType<typeof fakeCandidates>
  let service: TrendSummaryService
  let topic: IntelTopicEntity

  const seedBatch = (overrides: Partial<IntelCollectionEntity> = {}): IntelCollectionEntity => {
    const rows = [1, 3, 2].map(index =>
      videos.seed(
        videoRow(topic.id, index, {
          contentTags: index === 1 ? ['对比', '测评'] : ['对比'],
        }),
      ),
    )
    return collections.seed(
      socialCollectionRow(topic.id, {
        itemCount: rows.length,
        videoIds: rows.map(row => row.id),
        summaryStatus: TrendSummaryStatus.GENERATING,
        summaryAttempt: 1,
        ...overrides,
      }),
    )
  }

  beforeEach(() => {
    collections = new InMemoryRepository<IntelCollectionEntity>()
    videos = new InMemoryRepository<IntelSocialVideoEntity>()
    topics = new InMemoryRepository<IntelTopicEntity>()
    queue = new FakeQueue()
    agent = new MockAgentAdapter()
    candidates = fakeCandidates()
    service = trendSummaryServiceOf({ collections, queue, videos, topics, agent, candidates })
    topic = topics.seed(topicRow('阀门'))
  })

  it('enqueue 按 <批次 id>-summary-<轮次> 投递并去重', async () => {
    await service.enqueue('c1', 1)
    await service.enqueue('c1', 1)
    expect(queue.jobs).toEqual([
      {
        name: 'intel-summary',
        data: { collectionId: 'c1', attempt: 1 },
        opts: { jobId: 'c1-summary-1' },
      },
    ])
  })

  it('总结批次内容、保存结果并提交 trend 入库候选，累加批次候选数', async () => {
    const collection = seedBatch()
    const summarize = jest.spyOn(agent, 'summarizeSocialTrends')

    const result = await service.run({ collectionId: collection.id, attempt: 1 })

    expect(summarize).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: `${collection.id}-summary-1`, timeoutMs: 1000 }),
    )
    const prompt = summarize.mock.calls[0]![0].prompt
    // 播放量高的内容排在前面
    expect(prompt.indexOf('视频 3')).toBeLessThan(prompt.indexOf('视频 1'))
    expect(prompt).toContain('「阀门」行业')
    expect(result).toEqual({ collectionId: collection.id, candidateId: 'cand-1', skipped: false })
    const saved = collections.rows.get(collection.id)!
    expect(saved).toMatchObject({
      summaryStatus: TrendSummaryStatus.COMPLETED,
      summaryError: null,
      summaryCandidateId: 'cand-1',
      candidateCount: 1,
    })
    expect(saved.trendSummary?.topContentTags).toEqual([
      { tag: '对比', count: 3 },
      { tag: '测评', count: 1 },
    ])
    expect(candidates.submit).toHaveBeenCalledWith([
      expect.objectContaining({
        source: KnowledgeCandidateSource.INTEL_SOCIAL_SUMMARY,
        sourceRef: collection.id,
        sourceKey: `intel-social-summary:${collection.id}-1`,
        kind: KnowledgeEntryKind.TREND,
        category: 'trend',
        profileId: OWNER_PROFILE_ID,
        metadata: expect.objectContaining({
          topicId: topic.id,
          topicName: '阀门',
          placements: [SocialPlacement.TIKTOK_FEED, SocialPlacement.YOUTUBE_SHORTS],
          market: collection.market,
          language: collection.language,
          collectionId: collection.id,
          summaryAttempt: 1,
          collectedAt: collection.createdAt.toISOString(),
          confidence: PersonaConfidence.LOW,
          inferred: true,
        }),
      }),
    ])
    const content = candidates.submit.mock.calls[0]![0][0].content as string
    expect(content).toContain('不是平台统计数据')
    expect(content).toContain('## 开场钩子规律')
  })

  it('已完成但尚未提交候选时只补做提交，不再调用 Agent', async () => {
    const collection = seedBatch()
    await service.run({ collectionId: collection.id, attempt: 1 })
    collections.rows.get(collection.id)!.summaryCandidateId = null
    const summarize = jest.spyOn(agent, 'summarizeSocialTrends')

    const result = await service.run({ collectionId: collection.id, attempt: 1 })

    expect(summarize).not.toHaveBeenCalled()
    expect(result.candidateId).toBe('cand-1')
    expect(candidates.submit).toHaveBeenCalledTimes(2)
  })

  it('还没有企业画像时保存总结，但跳过入库提交', async () => {
    service = trendSummaryServiceOf({
      collections,
      queue,
      videos,
      topics,
      agent,
      candidates,
      enterpriseProfiles: fakeEnterpriseOwner(null),
    })
    const collection = seedBatch()
    const result = await service.run({ collectionId: collection.id, attempt: 1 })
    expect(result).toEqual({ collectionId: collection.id, candidateId: null, skipped: false })
    expect(candidates.submit).not.toHaveBeenCalled()
    expect(collections.rows.get(collection.id)).toMatchObject({
      summaryStatus: TrendSummaryStatus.COMPLETED,
      summaryCandidateId: null,
      candidateCount: 0,
    })
  })

  it('过期轮次或不在生成中时跳过', async () => {
    const stale = seedBatch({ summaryAttempt: 2 })
    const done = seedBatch({ summaryStatus: TrendSummaryStatus.FAILED })
    const summarize = jest.spyOn(agent, 'summarizeSocialTrends')

    expect((await service.run({ collectionId: stale.id, attempt: 1 })).skipped).toBe(true)
    expect((await service.run({ collectionId: done.id, attempt: 1 })).skipped).toBe(true)
    expect((await service.run({ collectionId: 'missing', attempt: 1 })).skipped).toBe(true)
    expect(summarize).not.toHaveBeenCalled()
  })

  it('没有内容或总结不可用时判定为不可重试', async () => {
    const empty = seedBatch({ videoIds: [] })
    await expect(service.run({ collectionId: empty.id, attempt: 1 })).rejects.toBeInstanceOf(
      UnrecoverableError,
    )

    const collection = seedBatch()
    jest
      .spyOn(agent, 'summarizeSocialTrends')
      .mockResolvedValue({ output: { summary: '' }, engine: 'mock', durationMs: 0 })
    await expect(service.run({ collectionId: collection.id, attempt: 1 })).rejects.toBeInstanceOf(
      UnrecoverableError,
    )
    expect(collections.rows.get(collection.id)!.summaryStatus).toBe(TrendSummaryStatus.GENERATING)
  })

  it('最终失败只标记仍在生成当前轮次的批次', async () => {
    const current = seedBatch()
    const newer = seedBatch({ summaryAttempt: 2 })

    await service.markFailed({ collectionId: current.id, attempt: 1 }, new Error('timeout'))
    await service.markFailed({ collectionId: newer.id, attempt: 1 }, new Error('timeout'))

    expect(collections.rows.get(current.id)).toMatchObject({
      summaryStatus: TrendSummaryStatus.FAILED,
      summaryError: 'timeout',
    })
    expect(collections.rows.get(newer.id)!.summaryStatus).toBe(TrendSummaryStatus.GENERATING)
  })
})
