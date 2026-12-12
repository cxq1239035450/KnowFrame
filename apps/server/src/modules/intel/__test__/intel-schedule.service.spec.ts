/**
 * @file 每日定时采集服务测试
 * @description 验证按配置时区计算日期键、为每个启用中的行业采集配置组织当天的热点资讯与爆款内容批次（schedule_key 含配置 id，没有关键词时用 Hashtag 正文，没有版位时不建爆款内容批次，沿用配置的市场与语言，爆款内容批次沿用配置的自动拆解补充维度与检索策略）、重复运行复用当天已有的批次、没有启用中的配置时跳过、一个批次失败不影响另一个，启动时按开关注册或移除定时任务，以及状态查询。
 */
import {
  INTEL_MAX_KEYWORDS,
  IntelCollectionKind,
  IntelCollector,
  IntelTrigger,
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialSearchStrategy,
  VideoAnalysisAspect,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockCrawlerAdapter } from '@integrations/crawler/adapters/mock.adapter'
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { IntelCollectionService } from '../collections/intel-collection.service'
import { IntelCollectorService } from '../collectors/intel-collector.service'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import {
  buildScheduledCollections,
  dateKeyInTimeZone,
  INTEL_SCHEDULER_ID,
  IntelScheduleService,
} from '../schedule/intel-schedule.service'
import { collectorConfig, socialConfig, topicRow, trendSummaryServiceOf } from './intel.fixtures'

class ScheduleQueue extends FakeQueue {
  upsertJobScheduler = jest.fn(async () => undefined)
  removeJobScheduler = jest.fn(async () => true)
  getJobScheduler = jest.fn(async () => ({ next: Date.parse('2026-01-02T00:00:00.000Z') }))
}

describe('dateKeyInTimeZone', () => {
  it('按指定时区取日期', () => {
    const instant = new Date('2026-01-01T17:30:00.000Z')
    expect(dateKeyInTimeZone(instant, 'Asia/Shanghai')).toBe('2026-01-02')
    expect(dateKeyInTimeZone(instant, 'America/Los_Angeles')).toBe('2026-01-01')
    expect(dateKeyInTimeZone(instant, 'UTC')).toBe('2026-01-01')
  })
})

describe('buildScheduledCollections', () => {
  const topic = {
    id: 't1',
    keywords: Array.from({ length: INTEL_MAX_KEYWORDS + 2 }, (_, i) => `关键词${i}`),
    hashtags: ['#camping'],
    placements: [SocialPlacement.TIKTOK_FEED],
    analysisAspects: [VideoAnalysisAspect.PACING],
    searchStrategies: [SocialSearchStrategy.ROTATE_ANGLES],
    market: PublishMarket.US,
    language: OutputLanguage.EN,
  }

  it('每个配置一个热点资讯批次与一个爆款内容批次，沿用配置的市场与语言', () => {
    const [news, social] = buildScheduledCollections('2026-01-01', topic)
    expect(news).toMatchObject({
      scheduleKey: '2026-01-01-t1-news',
      kind: IntelCollectionKind.NEWS,
      topicId: 't1',
      hashtags: [],
      placements: [],
      analysisAspects: [],
      searchStrategies: [],
      market: PublishMarket.US,
      language: OutputLanguage.EN,
    })
    expect(news!.keywords).toHaveLength(INTEL_MAX_KEYWORDS)
    expect(social).toMatchObject({
      scheduleKey: '2026-01-01-t1-social',
      kind: IntelCollectionKind.SOCIAL,
      hashtags: ['#camping'],
      sourceTypes: [],
      placements: [SocialPlacement.TIKTOK_FEED],
      analysisAspects: [VideoAnalysisAspect.PACING],
      searchStrategies: [SocialSearchStrategy.ROTATE_ANGLES],
    })
  })

  it('没有关键词时热点资讯用 Hashtag 正文，没有版位时不建爆款内容批次', () => {
    const inputs = buildScheduledCollections('2026-01-01', {
      ...topic,
      keywords: [],
      placements: [],
    })
    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toMatchObject({ kind: IntelCollectionKind.NEWS, keywords: ['camping'] })
  })
})

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'

describe('IntelScheduleService', () => {
  let collections: InMemoryRepository<IntelCollectionEntity>
  let topics: InMemoryRepository<IntelTopicEntity>
  let queue: ScheduleQueue
  let collectionService: IntelCollectionService

  const serviceWith = (
    overrides: Record<string, unknown> = {},
    ids = [WORKSPACE_ID],
  ): IntelScheduleService =>
    new IntelScheduleService(
      queue as never,
      collectionService,
      topics as never,
      collections as never,
      socialConfig(overrides) as never,
      { listIds: async () => ids } as never,
    )

  beforeEach(() => {
    collections = new InMemoryRepository<IntelCollectionEntity>()
    topics = new InMemoryRepository<IntelTopicEntity>()
    queue = new ScheduleQueue()
    collectionService = new IntelCollectionService(
      collections as never,
      queue as never,
      new IntelCollectorService(
        new MockCrawlerAdapter(),
        new MockAgentAdapter(),
        collectorConfig({ INTEL_COLLECTOR: IntelCollector.CRAWLER }) as never,
      ),
      topics as never,
      trendSummaryServiceOf({ collections, queue: queue as never, topics }),
      { resolveContentForPrompt: jest.fn(), resolveContentOrNull: jest.fn() } as never,
    )
  })

  it('为每个启用中的配置创建当天的两个批次，重复运行复用已有批次', async () => {
    const acme = topics.seed(topicRow('户外储能', { keywords: ['户外电源'] }))
    topics.seed(topicRow('Old', { enabled: false }))
    const service = serviceWith()
    const firedAt = new Date('2026-01-01T00:00:00.000Z')

    const result = await service.run(firedAt)
    const again = await service.run(firedAt)

    expect(result.dateKey).toBe('2026-01-01')
    expect(again.collectionIds).toEqual(result.collectionIds)
    expect(collections.all()).toHaveLength(2)
    const byKind = new Map(collections.all().map(row => [row.kind, row]))
    expect(byKind.get(IntelCollectionKind.NEWS)).toMatchObject({
      trigger: IntelTrigger.SCHEDULE,
      scheduleKey: `2026-01-01-${acme.id}-news`,
      topicId: acme.id,
      keywords: ['户外电源'],
      collector: IntelCollector.CRAWLER,
    })
    expect(byKind.get(IntelCollectionKind.SOCIAL)).toMatchObject({
      trigger: IntelTrigger.SCHEDULE,
      scheduleKey: `2026-01-01-${acme.id}-social`,
      topicId: acme.id,
      hashtags: ['#camping'],
      placements: acme.placements,
      market: PublishMarket.US,
      collector: IntelCollector.AGENT,
    })
    expect(queue.jobs).toHaveLength(2)
  })

  it('没有启用中的配置时跳过', async () => {
    const result = await serviceWith().run(new Date('2026-01-01T00:00:00.000Z'))
    expect(result.collectionIds).toEqual([])
    expect(collections.all()).toHaveLength(0)
  })

  it('逐企业读取采集配置，单个空间失败时仍把其他空间的任务投递给原企业', async () => {
    const second = '00000000-0000-4000-8000-000000000002'
    topics.seed(topicRow('户外储能'))
    const find = topics.find.bind(topics)
    const visits: (string | undefined)[] = []
    jest.spyOn(topics, 'find').mockImplementation(async options => {
      visits.push(currentWorkspaceId())
      if (currentWorkspaceId() === WORKSPACE_ID) throw new Error('first unavailable')
      return find(options)
    })
    const service = serviceWith({}, [WORKSPACE_ID, second])
    await expect(service.run(new Date())).rejects.toThrow('first unavailable')
    expect(visits).toEqual([WORKSPACE_ID, second])
    expect(collections.all().map(row => row.profileId)).toEqual([second, second])
    expect(queue.jobs.map(item => item.data)).toEqual([
      expect.objectContaining({ workspaceId: second }),
      expect.objectContaining({ workspaceId: second }),
    ])
    expect(currentWorkspaceId()).toBeUndefined()
  })

  it('一个批次下发失败不影响另一个，随后抛出交给队列重试', async () => {
    topics.seed(topicRow('户外储能'))
    queue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(serviceWith().run(new Date('2026-01-01T00:00:00.000Z'))).rejects.toThrow(
      'redis down',
    )
    expect(collections.all()).toHaveLength(2)
    expect(queue.jobs).toHaveLength(1)
  })

  it('启动时按开关注册或移除定时任务', async () => {
    await serviceWith().onApplicationBootstrap()
    expect(queue.removeJobScheduler).toHaveBeenCalledWith(INTEL_SCHEDULER_ID)

    await serviceWith({ INTEL_SCHEDULE_ENABLED: true }).onApplicationBootstrap()
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      INTEL_SCHEDULER_ID,
      { pattern: '0 8 * * *', tz: 'Asia/Shanghai' },
      { name: 'intel-schedule', data: {} },
    )
  })

  it('状态包含下次与最近一次运行时间和启用中的配置数', async () => {
    topics.seed(topicRow('户外储能'))
    const closed = await serviceWith().getStatus()
    expect(closed).toMatchObject({ enabled: false, nextRunAt: null, lastRunAt: null })

    const service = serviceWith({ INTEL_SCHEDULE_ENABLED: true })
    await service.run(new Date('2026-01-01T00:00:00.000Z'))
    const status = await service.getStatus()
    expect(status).toMatchObject({
      enabled: true,
      cron: '0 8 * * *',
      timezone: 'Asia/Shanghai',
      nextRunAt: '2026-01-02T00:00:00.000Z',
      enabledTopicCount: 1,
    })
    expect(status.lastRunAt).not.toBeNull()
  })
})
