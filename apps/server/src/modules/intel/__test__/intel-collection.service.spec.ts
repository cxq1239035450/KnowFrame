/**
 * @file 采集批次服务测试
 * @description 验证手动采集的批次创建（热点资讯只采集行业动态）和 jobId、下发失败标记 failed，手动发起爆款内容采集原样使用关键词、Hashtag、版位、市场与语言并校验关联的行业采集配置、自动拆解的补充维度与检索策略（请求 > 配置 > 全部），每日定时采集按 schedule_key 复用批次，按类型与配置过滤列表并展示配置名称，重新校验的允许条件与轮次推进，以及重新生成爆款规律总结的允许条件、轮次推进、执行中判断与下发失败处理。
 */
import {
  ALL_SOCIAL_SEARCH_STRATEGIES,
  ALL_VIDEO_ANALYSIS_ASPECTS,
  BotReviewStatus,
  ErrorCode,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelCollector,
  IntelSourceType,
  IntelTrigger,
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialSearchStrategy,
  TrendSummaryStatus,
  VideoAnalysisAspect,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { BusinessException } from '@exceptions/business.exception'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockCrawlerAdapter } from '@integrations/crawler/adapters/mock.adapter'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { IntelCollectionService } from '../collections/intel-collection.service'
import { IntelCollectorService } from '../collectors/intel-collector.service'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import {
  collectionRow,
  collectorConfig,
  socialCollectionRow,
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

describe('IntelCollectionService', () => {
  let collections: InMemoryRepository<IntelCollectionEntity>
  let topics: InMemoryRepository<IntelTopicEntity>
  let queue: FakeQueue
  let service: IntelCollectionService

  const expectConflict = async (promise: Promise<unknown>): Promise<void> => {
    await expect(promise).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
  }

  beforeEach(() => {
    enterpriseProfiles.resolveContentForPrompt.mockReset().mockResolvedValue(null)
    enterpriseProfiles.resolveContentOrNull.mockReset().mockResolvedValue(null)
    collections = new InMemoryRepository<IntelCollectionEntity>()
    topics = new InMemoryRepository<IntelTopicEntity>()
    queue = new FakeQueue()
    service = new IntelCollectionService(
      collections as never,
      queue as never,
      new IntelCollectorService(
        new MockCrawlerAdapter(),
        new MockAgentAdapter(),
        collectorConfig({ INTEL_COLLECTOR: IntelCollector.CRAWLER }) as never,
      ),
      topics as never,
      trendSummaryServiceOf({ collections, queue, topics }),
      enterpriseProfiles as never,
    )
  })

  it('指定的企业画像必须已生成完成，并记录到批次', async () => {
    const view = await service.create({
      keywords: ['阀门'],
      topicId: null,
      profileId: PROFILE_ID,
      market: PublishMarket.GLOBAL,
      language: null,
    })
    expect(enterpriseProfiles.resolveContentForPrompt).toHaveBeenCalledWith(PROFILE_ID)
    expect(view.profileId).toBe(PROFILE_ID)

    enterpriseProfiles.resolveContentForPrompt.mockRejectedValueOnce(
      BusinessException.invalidState('企业画像还没有生成成功'),
    )
    await expect(
      service.create({
        keywords: ['阀门'],
        topicId: null,
        profileId: PROFILE_ID,
        market: PublishMarket.GLOBAL,
        language: null,
      }),
    ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
    expect(collections.all()).toHaveLength(1)
  })

  it('未显式指定画像的批次归属当前企业，请求其他企业时不落库或投递', async () => {
    const request = {
      keywords: ['阀门'],
      topicId: null,
      profileId: null,
      market: PublishMarket.GLOBAL,
      language: null,
    }
    await runInWorkspace(PROFILE_ID, async () => {
      const batch = await service.create(request)
      expect(batch.profileId).toBe(PROFILE_ID)
      await expectConflict(
        service.create({ ...request, profileId: '00000000-0000-4000-8000-000000000002' }),
      )
      expect(collections.all()).toHaveLength(1)
      expect(queue.jobs).toHaveLength(1)
    })
  })

  it('手动采集只采集行业动态，以批次 id 作为 jobId，返回批次视图', async () => {
    const view = await service.create({
      keywords: ['手表'],
      topicId: null,
      profileId: null,
      market: PublishMarket.GLOBAL,
      language: null,
    })
    expect(view).toMatchObject({
      collector: IntelCollector.CRAWLER,
      kind: IntelCollectionKind.NEWS,
      trigger: IntelTrigger.MANUAL,
      topicId: null,
      topicName: null,
      placements: [],
      personaCount: 0,
      status: IntelCollectionStatus.COLLECTING,
      sourceTypes: [IntelSourceType.INDUSTRY],
      review: { status: BotReviewStatus.PENDING, running: false, scorecard: null },
    })
    expect(queue.jobs).toEqual([
      {
        name: 'collect',
        data: {
          collectionId: view.id,
          keywords: ['手表'],
          sourceTypes: [IntelSourceType.INDUSTRY],
        },
        opts: { jobId: `${view.id}-collect` },
      },
    ])
  })

  it('下发采集失败时批次标记为 failed 并抛出错误', async () => {
    queue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(
      service.create({
        keywords: ['手表'],
        topicId: null,
        profileId: null,
        market: PublishMarket.GLOBAL,
        language: null,
      }),
    ).rejects.toThrow('redis down')
    expect(collections.all()[0]).toMatchObject({
      status: IntelCollectionStatus.FAILED,
      error: '下发采集失败：redis down',
    })
  })

  it('列表与详情展示校验是否执行中', async () => {
    const row = collections.seed(
      collectionRow({ status: IntelCollectionStatus.REVIEWING, reviewAttempt: 1, newItemCount: 1 }),
    )
    queue.states.set(`${row.id}-review-1`, 'active')
    const page = await service.list({ page: 1, pageSize: 20 })
    expect(page.items[0]!.review.running).toBe(true)
    expect((await service.get(row.id)).review.running).toBe(true)
  })

  describe('createSocial', () => {
    const request = {
      profileId: null,
      keywords: ['户外电源'],
      hashtags: ['#camping'],
      placements: [SocialPlacement.TIKTOK_FEED],
      market: PublishMarket.US,
      language: OutputLanguage.EN,
      analysisAspects: null,
      searchStrategies: null,
    }

    it('原样使用请求的采集范围创建爆款内容批次，固定由 Agent 采集，展示配置名称', async () => {
      const topic = topics.seed(topicRow('户外储能'))

      const view = await service.createSocial({ ...request, topicId: topic.id })

      expect(view).toMatchObject({
        kind: IntelCollectionKind.SOCIAL,
        trigger: IntelTrigger.MANUAL,
        topicId: topic.id,
        topicName: '户外储能',
        keywords: ['户外电源'],
        hashtags: ['#camping'],
        sourceTypes: [],
        placements: [SocialPlacement.TIKTOK_FEED],
        market: PublishMarket.US,
        language: OutputLanguage.EN,
        collector: IntelCollector.AGENT,
        status: IntelCollectionStatus.COLLECTING,
      })
      expect(queue.jobs[0]).toMatchObject({
        name: 'collect',
        opts: { jobId: `${view.id}-collect` },
      })
    })

    it('自动拆解的补充维度：请求指定时原样使用，否则取配置的取值，没有配置时全部分析', async () => {
      const topic = topics.seed(
        topicRow('户外储能', { analysisAspects: [VideoAnalysisAspect.VIRALITY] }),
      )
      const inherited = await service.createSocial({ ...request, topicId: topic.id })
      expect(inherited.analysisAspects).toEqual([VideoAnalysisAspect.VIRALITY])
      const explicit = await service.createSocial({
        ...request,
        topicId: topic.id,
        analysisAspects: [],
      })
      expect(explicit.analysisAspects).toEqual([])
      const standalone = await service.createSocial({ ...request, topicId: null })
      expect(standalone.analysisAspects).toEqual([...ALL_VIDEO_ANALYSIS_ASPECTS])
      const news = await service.create({
        keywords: ['手表'],
        topicId: topic.id,
        profileId: null,
        market: PublishMarket.GLOBAL,
        language: null,
      })
      expect(news.analysisAspects).toEqual([])
      expect(news.searchStrategies).toEqual([])
    })

    it('检索策略：请求指定时原样使用，否则取配置的取值，没有配置时全部启用', async () => {
      const topic = topics.seed(
        topicRow('户外储能', { searchStrategies: [SocialSearchStrategy.EXCLUDE_SEEN] }),
      )
      const inherited = await service.createSocial({ ...request, topicId: topic.id })
      expect(inherited.searchStrategies).toEqual([SocialSearchStrategy.EXCLUDE_SEEN])
      const explicit = await service.createSocial({
        ...request,
        topicId: topic.id,
        searchStrategies: [],
      })
      expect(explicit.searchStrategies).toEqual([])
      const standalone = await service.createSocial({ ...request, topicId: null })
      expect(standalone.searchStrategies).toEqual([...ALL_SOCIAL_SEARCH_STRATEGIES])
    })

    it('不关联配置时也可以按关键词采集', async () => {
      const view = await service.createSocial({ ...request, topicId: null })
      expect(view).toMatchObject({ topicId: null, topicName: null })
    })

    it('关联的配置不存在返回 404，不创建批次', async () => {
      await expect(
        service.createSocial({ ...request, topicId: '00000000-0000-4000-8000-000000000999' }),
      ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
      expect(collections.all()).toHaveLength(0)
      expect(queue.jobs).toHaveLength(0)
    })
  })

  describe('startScheduled', () => {
    const input = {
      scheduleKey: '2026-01-01-t1-news',
      kind: IntelCollectionKind.NEWS,
      topicId: 't1',
      profileId: null,
      keywords: ['Acme'],
      hashtags: [],
      sourceTypes: [IntelSourceType.INDUSTRY],
      placements: [],
      analysisAspects: [],
      searchStrategies: [],
      market: PublishMarket.US,
      language: null,
    }

    it('同一 scheduleKey 只创建一个批次，仍在采集中时重新投递（按 jobId 去重）', async () => {
      const first = await service.startScheduled(input)
      const second = await service.startScheduled(input)

      expect(second.id).toBe(first.id)
      expect(collections.all()).toHaveLength(1)
      expect(first).toMatchObject({
        trigger: IntelTrigger.SCHEDULE,
        scheduleKey: input.scheduleKey,
      })
      expect(queue.add).toHaveBeenCalledTimes(2)
      expect(queue.jobs).toHaveLength(1)
    })

    it('已离开采集中的批次不再投递', async () => {
      const first = await service.startScheduled(input)
      collections.rows.get(first.id)!.status = IntelCollectionStatus.COMPLETED
      await service.startScheduled(input)
      expect(queue.add).toHaveBeenCalledTimes(1)
    })
  })

  it('列表按类型、触发方式与配置过滤，并展示配置名称', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    collections.seed(collectionRow())
    collections.seed(socialCollectionRow(null))
    const social = collections.seed(socialCollectionRow(topic.id))
    const page = await service.list({
      page: 1,
      pageSize: 20,
      kind: IntelCollectionKind.SOCIAL,
      trigger: IntelTrigger.MANUAL,
      topicId: topic.id,
    })
    expect(page.items.map(item => [item.id, item.topicName])).toEqual([[social.id, '户外储能']])
  })

  describe('retryReview', () => {
    it('爆款内容批次按采集到的内容数判断是否需要校验', async () => {
      const row = collections.seed(
        socialCollectionRow(null, {
          status: IntelCollectionStatus.COMPLETED,
          itemCount: 2,
          newItemCount: 0,
          reviewAttempt: 1,
          reviewStatus: BotReviewStatus.FAILED,
        }),
      )
      await service.retryReview(row.id)
      expect(collections.rows.get(row.id)!.reviewAttempt).toBe(2)

      const empty = collections.seed(
        socialCollectionRow(null, { status: IntelCollectionStatus.COMPLETED, itemCount: 0 }),
      )
      await expectConflict(service.retryReview(empty.id))
    })

    it('校验失败的批次推进轮次后重新下发校验任务', async () => {
      const row = collections.seed(
        collectionRow({
          status: IntelCollectionStatus.COMPLETED,
          newItemCount: 2,
          reviewAttempt: 1,
          reviewStatus: BotReviewStatus.FAILED,
          reviewError: 'bot down',
        }),
      )
      const view = await service.retryReview(row.id)

      expect(view).toMatchObject({
        status: IntelCollectionStatus.REVIEWING,
        review: { status: BotReviewStatus.PENDING, error: null, running: true },
      })
      expect(queue.jobs).toEqual([
        expect.objectContaining({
          name: 'intel-review',
          data: { collectionId: row.id, attempt: 2 },
          opts: { jobId: `${row.id}-review-2` },
        }),
      ])
    })

    it('校验中断（队列中已无当前轮次任务）时允许重新校验，执行中返回 409', async () => {
      const row = collections.seed(
        collectionRow({
          status: IntelCollectionStatus.REVIEWING,
          newItemCount: 1,
          reviewAttempt: 1,
        }),
      )
      await service.retryReview(row.id)
      expect(collections.rows.get(row.id)!.reviewAttempt).toBe(2)
      await expectConflict(service.retryReview(row.id))
    })

    it('提交入库审批失败的批次允许重新校验', async () => {
      const row = collections.seed(
        collectionRow({
          status: IntelCollectionStatus.COMPLETED,
          newItemCount: 1,
          reviewAttempt: 1,
          reviewStatus: BotReviewStatus.COMPLETED,
          error: '提交入库审批失败：db down',
        }),
      )
      await service.retryReview(row.id)
      expect(collections.rows.get(row.id)).toMatchObject({ reviewAttempt: 2, error: null })
    })

    it('已完成、无新资料、采集中或采集失败的批次返回 409', async () => {
      const cases = [
        collectionRow({
          status: IntelCollectionStatus.COMPLETED,
          newItemCount: 1,
          reviewAttempt: 1,
          reviewStatus: BotReviewStatus.COMPLETED,
        }),
        collectionRow({ status: IntelCollectionStatus.COMPLETED, newItemCount: 0 }),
        collectionRow({ status: IntelCollectionStatus.COLLECTING }),
        collectionRow({ status: IntelCollectionStatus.FAILED }),
      ]
      for (const row of cases) await expectConflict(service.retryReview(collections.seed(row).id))
      expect(queue.jobs).toHaveLength(0)
    })

    it('批次不存在时返回 404', async () => {
      await expect(service.retryReview('missing')).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
    })
  })

  describe('retrySummary', () => {
    const summaryRow = (overrides: Partial<IntelCollectionEntity> = {}) =>
      socialCollectionRow(null, {
        status: IntelCollectionStatus.COMPLETED,
        itemCount: 2,
        summaryStatus: TrendSummaryStatus.FAILED,
        summaryAttempt: 1,
        summaryError: 'agent timeout',
        ...overrides,
      })

    it('失败的总结推进轮次、清空上一轮结果后重新下发，视图显示执行中', async () => {
      const row = collections.seed(summaryRow({ summaryCandidateId: 'cand-old' }))

      const view = await service.retrySummary(row.id)

      expect(view).toMatchObject({
        summaryStatus: TrendSummaryStatus.GENERATING,
        summaryRunning: true,
        summaryError: null,
        trendSummary: null,
        summaryCandidateId: null,
      })
      expect(queue.jobs).toEqual([
        expect.objectContaining({
          name: 'intel-summary',
          data: { collectionId: row.id, attempt: 2 },
          opts: { jobId: `${row.id}-summary-2` },
        }),
      ])
    })

    it('生成中断（队列中已无当前轮次任务）时允许重新生成，执行中返回 409', async () => {
      const row = collections.seed(summaryRow({ summaryStatus: TrendSummaryStatus.GENERATING }))
      expect((await service.get(row.id)).summaryRunning).toBe(false)

      await service.retrySummary(row.id)
      expect(collections.rows.get(row.id)!.summaryAttempt).toBe(2)
      await expectConflict(service.retrySummary(row.id))
    })

    it('已完成的总结可以重新生成', async () => {
      const row = collections.seed(summaryRow({ summaryStatus: TrendSummaryStatus.COMPLETED }))
      await service.retrySummary(row.id)
      expect(collections.rows.get(row.id)!.summaryAttempt).toBe(2)
    })

    it('热点资讯、没有内容、采集中或采集失败的批次返回 409', async () => {
      const cases = [
        collectionRow({ status: IntelCollectionStatus.COMPLETED, newItemCount: 2, itemCount: 2 }),
        summaryRow({ itemCount: 0 }),
        summaryRow({ status: IntelCollectionStatus.COLLECTING }),
        summaryRow({ status: IntelCollectionStatus.FAILED }),
      ]
      for (const row of cases) await expectConflict(service.retrySummary(collections.seed(row).id))
      expect(queue.jobs).toHaveLength(0)
    })

    it('下发失败时把总结标记为 failed 并抛出错误', async () => {
      const row = collections.seed(summaryRow())
      queue.add.mockRejectedValueOnce(new Error('redis down'))

      await expect(service.retrySummary(row.id)).rejects.toThrow('redis down')
      expect(collections.rows.get(row.id)).toMatchObject({
        summaryStatus: TrendSummaryStatus.FAILED,
        summaryAttempt: 2,
        summaryError: '下发爆款规律总结失败：redis down',
      })
    })
  })
})
