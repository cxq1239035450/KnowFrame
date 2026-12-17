/**
 * @file 采集执行服务测试
 * @description 验证 Agent 与爬虫两种采集方式：新资料带批次 id 保存、批次在提交后才下发校验、没有新资料时直接完成、不直接写入知识库、重试时不重复采集；爆款内容批次交给爆款内容采集服务，有内容时同时下发校验与爆款规律总结，没有内容时直接完成，最终失败时已边采边写入内容的按已有内容结束。区分 Agent 产出和爬虫批次，重试不重复反馈。
 */
import { EventEmitter2 } from '@nestjs/event-emitter'
import {
  AgentFeedbackKind,
  BotReviewStatus,
  IntelCollectionStatus,
  IntelCollector,
  IntelSourceType,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockCrawlerAdapter } from '@integrations/crawler/adapters/mock.adapter'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { IntelCollectorService } from '../collectors/intel-collector.service'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelItemEntity } from '../entities/intel-item.entity'
import type { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import { IntelCollectService } from '../intel-collect.service'
import type { IntelCollectJobData } from '../intel.types'
import { cleanText } from '../pipeline/clean'
import { contentHashOf } from '../pipeline/dedupe'
import { SocialCollectService } from '../social/social-collect.service'
import {
  collectionRow,
  collectorConfig,
  socialCollectionRow,
  socialConfig,
  topicRow,
  trendSummaryServiceOf,
} from './intel.fixtures'

const enterpriseProfiles: {
  resolveContentForPrompt: jest.Mock
  resolveContentOrNull: jest.Mock
} = {
  resolveContentForPrompt: jest.fn(async () => null),
  resolveContentOrNull: jest.fn(async () => null),
}

const PROFILE_ID = '00000000-0000-4000-8000-000000000001'

/** 最小可用的企业画像内容，验证画像要点进入采集提示词 */
const profileContent = () => ({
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
})

describe('IntelCollectService', () => {
  let collections: InMemoryRepository<IntelCollectionEntity>
  let items: InMemoryRepository<IntelItemEntity>
  let topics: InMemoryRepository<IntelTopicEntity>
  let videos: InMemoryRepository<IntelSocialVideoEntity>
  let queue: FakeQueue
  let agent: MockAgentAdapter
  let crawler: MockCrawlerAdapter
  let service: IntelCollectService
  const feedback = jest.fn()

  const jobOf = (collection: IntelCollectionEntity): IntelCollectJobData => ({
    collectionId: collection.id,
    keywords: collection.keywords,
    sourceTypes: collection.sourceTypes,
  })

  beforeEach(() => {
    feedback.mockClear()
    enterpriseProfiles.resolveContentForPrompt.mockReset().mockResolvedValue(null)
    enterpriseProfiles.resolveContentOrNull.mockReset().mockResolvedValue(null)
    collections = new InMemoryRepository<IntelCollectionEntity>()
    items = new InMemoryRepository<IntelItemEntity>({}, ['contentHash'])
    queue = new FakeQueue()
    agent = new MockAgentAdapter()
    crawler = new MockCrawlerAdapter()
    topics = new InMemoryRepository<IntelTopicEntity>()
    videos = new InMemoryRepository<IntelSocialVideoEntity>({}, ['urlKey'])
    service = new IntelCollectService(
      new IntelCollectorService(crawler, agent, collectorConfig() as never),
      items as never,
      collections as never,
      queue as never,
      new SocialCollectService(
        agent,
        topics as never,
        videos as never,
        collections as never,
        new EventEmitter2(),
        socialConfig() as never,
        enterpriseProfiles as never,
      ),
      trendSummaryServiceOf({ collections, queue, videos, topics, agent }),
      enterpriseProfiles as never,
      { feedback } as never,
    )
  })

  it('爆款内容批次交给爆款内容采集服务，保存内容后同时下发校验与爆款规律总结', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    const collection = collections.seed(socialCollectionRow(topic.id))
    const collectIntel = jest.spyOn(agent, 'collectIntel')

    const result = await service.collect(jobOf(collection))

    expect(collectIntel).not.toHaveBeenCalled()
    expect(result).toMatchObject({ itemCount: 2, newItemCount: 2, skipped: false })
    expect(videos.all()).toHaveLength(2)
    expect(items.all()).toHaveLength(0)
    expect(collections.rows.get(collection.id)).toMatchObject({
      status: IntelCollectionStatus.REVIEWING,
      reviewAttempt: 1,
      summaryStatus: TrendSummaryStatus.GENERATING,
      summaryAttempt: 1,
    })
    expect(queue.jobs.map(job => [job.name, job.opts.jobId])).toEqual([
      ['intel-review', `${collection.id}-review-1`],
      ['intel-summary', `${collection.id}-summary-1`],
    ])
  })

  it('爆款内容批次没有采集到内容时直接完成，不下发校验与总结', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    jest
      .spyOn(agent, 'collectSocialVideos')
      .mockResolvedValue({ output: { videos: [] }, engine: 'mock', durationMs: 0 })

    await service.collect(jobOf(collection))

    expect(collections.rows.get(collection.id)).toMatchObject({
      status: IntelCollectionStatus.COMPLETED,
      summaryStatus: TrendSummaryStatus.NONE,
    })
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('Agent 采集：只保存行业动态的新资料（带批次 id），批次进入校验并在提交后下发校验任务', async () => {
    const collection = collections.seed(collectionRow())
    const collect = jest.spyOn(agent, 'collectIntel')
    queue.add.mockImplementationOnce(async (_name, _data, opts) => {
      // 下发校验时批次状态必须已经提交，否则 worker 的回报会被条件更新丢弃
      expect(collections.rows.get(collection.id)!.status).toBe(IntelCollectionStatus.REVIEWING)
      return { id: opts.jobId }
    })

    const result = await service.collect(jobOf(collection))

    expect(collect).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: `${collection.id}-collect`, maxItems: 10 }),
    )
    expect(feedback).toHaveBeenCalledWith(
      { operation: 'collectIntel', key: `${collection.id}-collect` },
      {
        kind: AgentFeedbackKind.OUTPUT,
        eventKey: `output-${collection.id}`,
        metrics: { itemCount: 1, newItemCount: 1, partial: 0 },
      },
    )
    expect(result).toEqual({
      collectionId: collection.id,
      itemCount: 1,
      newItemCount: 1,
      skipped: false,
    })
    expect(items.all().map(item => [item.collectionId, item.sourceType])).toEqual([
      [collection.id, IntelSourceType.INDUSTRY],
    ])
    expect(collections.rows.get(collection.id)).toMatchObject({
      status: IntelCollectionStatus.REVIEWING,
      engine: 'mock',
      itemCount: 1,
      newItemCount: 1,
      reviewStatus: BotReviewStatus.PENDING,
      reviewAttempt: 1,
    })
    expect(queue.add).toHaveBeenCalledWith(
      'intel-review',
      { collectionId: collection.id, attempt: 1 },
      { jobId: `${collection.id}-review-1` },
    )
  })

  it('Agent 采集只保留批次要求的来源类型', async () => {
    const collection = collections.seed(
      collectionRow({ sourceTypes: [IntelSourceType.COMPETITOR] }),
    )
    await service.collect(jobOf(collection))
    expect(items.all().map(item => item.sourceType)).toEqual([IntelSourceType.COMPETITOR])
  })

  it('热点资讯采集结合批次指定的企业画像：提示词带画像要点', async () => {
    enterpriseProfiles.resolveContentOrNull.mockResolvedValue(profileContent())
    const collection = collections.seed(collectionRow({ profileId: PROFILE_ID }))
    const collect = jest.spyOn(agent, 'collectIntel')

    await service.collect(jobOf(collection))

    expect(enterpriseProfiles.resolveContentOrNull).toHaveBeenCalledWith(PROFILE_ID)
    expect(collect).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: expect.stringContaining('<企业画像>') }),
    )
    expect(collect).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: expect.stringContaining('企业：DQSV（工业阀门制造）') }),
    )
  })

  it('爬虫采集：按批次的来源类型调用 crawler，并以 CRAWLER_PROVIDER 记录引擎', async () => {
    const collection = collections.seed(collectionRow({ collector: IntelCollector.CRAWLER }))
    const agentCollect = jest.spyOn(agent, 'collectIntel')

    const result = await service.collect(jobOf(collection))

    // 行业动态 3 条，其中最后一条与第一条重复
    expect(result.itemCount).toBe(2)
    expect(agentCollect).not.toHaveBeenCalled()
    expect(feedback).not.toHaveBeenCalled()
    expect(collections.rows.get(collection.id)).toMatchObject({
      engine: 'firecrawl',
      newItemCount: 2,
      status: IntelCollectionStatus.REVIEWING,
    })
  })

  it('没有新资料时直接完成批次，不下发校验任务', async () => {
    const collection = collections.seed(collectionRow({ collector: IntelCollector.CRAWLER }))
    const docs = await Promise.all(
      [IntelSourceType.INDUSTRY].map(sourceType =>
        crawler.search({ keywords: ['手表'], sourceType, limit: 3 }),
      ),
    )
    for (const doc of docs.flat()) {
      items.seed({ contentHash: contentHashOf(cleanText(doc.rawContent)), collectionId: 'other' })
    }

    const result = await service.collect(jobOf(collection))

    expect(result).toMatchObject({ itemCount: 2, newItemCount: 0 })
    expect(collections.rows.get(collection.id)).toMatchObject({
      status: IntelCollectionStatus.COMPLETED,
      reviewStatus: BotReviewStatus.PENDING,
      reviewAttempt: 0,
    })
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('重试时已进入校验的批次不再采集，只补发校验任务（按 jobId 去重）', async () => {
    const collection = collections.seed(collectionRow())
    await service.collect(jobOf(collection))
    const collect = jest.spyOn(agent, 'collectIntel')

    const again = await service.collect(jobOf(collection))

    expect(again.skipped).toBe(true)
    expect(feedback).toHaveBeenCalledTimes(1)
    expect(collect).not.toHaveBeenCalled()
    expect(queue.add).toHaveBeenCalledTimes(2)
    expect(queue.jobs).toHaveLength(1)
  })

  it('上一次已保存资料后失败，重试仍把这些资料计入本批次', async () => {
    const collection = collections.seed(collectionRow())
    await service.collect(jobOf(collection))
    collections.rows.get(collection.id)!.status = IntelCollectionStatus.COLLECTING

    await service.collect(jobOf(collection))

    expect(collections.rows.get(collection.id)!.newItemCount).toBe(1)
    expect(items.all()).toHaveLength(1)
  })

  it('已失败的批次直接跳过', async () => {
    const failed = collections.seed(collectionRow({ status: IntelCollectionStatus.FAILED }))
    expect((await service.collect(jobOf(failed))).skipped).toBe(true)
  })

  it('最终失败只标记仍在采集中的批次', async () => {
    const collecting = collections.seed(collectionRow())
    const reviewing = collections.seed(collectionRow({ status: IntelCollectionStatus.REVIEWING }))

    await service.markFailed(jobOf(collecting), new Error('timeout'))
    await service.markFailed(jobOf(reviewing), new Error('timeout'))

    expect(collections.rows.get(collecting.id)).toMatchObject({
      status: IntelCollectionStatus.FAILED,
      error: 'timeout',
    })
    expect(collections.rows.get(reviewing.id)!.status).toBe(IntelCollectionStatus.REVIEWING)
  })

  it('爆款内容批次最终失败时已边采边写入内容：按已有内容结束并下发校验与总结', async () => {
    const collection = collections.seed(socialCollectionRow(null))
    jest.spyOn(agent, 'collectSocialVideos').mockImplementation(async input => {
      const { output } = await new MockAgentAdapter().collectSocialVideos(input)
      await input.onPartialItems?.(output.videos as Record<string, unknown>[])
      throw new Error('job stalled more than allowable limit')
    })
    await expect(service.collect(jobOf(collection))).rejects.toThrow('stalled')

    await service.markFailed(jobOf(collection), new Error('job stalled more than allowable limit'))

    expect(collections.rows.get(collection.id)).toMatchObject({
      status: IntelCollectionStatus.REVIEWING,
      itemCount: 2,
    })
    expect(queue.jobs.map(job => job.name)).toEqual(['intel-review', 'intel-summary'])
  })
})
