/**
 * @file 定时采集服务测试
 * @description 验证按到期时刻组织批次（schedule_key 含本地日期与时刻、按勾选的采集内容建批次、没有关键词时用 Hashtag 正文、没有版位时不建爆款内容批次、沿用配置的市场语言与补充维度）、每分钟检查只派发到期时刻（补跑窗口、配置创建前的时刻、停用 / 仅手动 / 非执行日跳过）、重复检查复用已有批次且已结束的批次不再投递、单个企业或批次失败不影响其他，启动时按开关注册每分钟检查并移除旧触发器，以及状态与下一次执行时间。
 */
import {
  INTEL_MAX_KEYWORDS,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelCollector,
  IntelScheduleFrequency,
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
  INTEL_SCHEDULER_ID,
  IntelScheduleService,
  type ScheduleTopic,
  TICK_JOB_OPTIONS,
} from '../schedule/intel-schedule.service'
import { collectorConfig, socialConfig, topicRow, trendSummaryServiceOf } from './intel.fixtures'

class ScheduleQueue extends FakeQueue {
  upsertJobScheduler = jest.fn(async () => undefined)
  removeJobScheduler = jest.fn(async () => true)
}

/** 2026-01-01（周四）08:00 Asia/Shanghai 之后 30 秒 */
const AT_0800 = new Date('2026-01-01T00:00:30.000Z')
const LONG_AGO = new Date('2025-06-01T00:00:00.000Z')
const slot = { dateKey: '2026-01-01', time: '08:00' }

describe('buildScheduledCollections', () => {
  const topic: ScheduleTopic = {
    id: 't1',
    keywords: Array.from({ length: INTEL_MAX_KEYWORDS + 2 }, (_, i) => `关键词${i}`),
    hashtags: ['#camping'],
    placements: [SocialPlacement.TIKTOK_FEED],
    analysisAspects: [VideoAnalysisAspect.PACING],
    searchStrategies: [SocialSearchStrategy.ROTATE_ANGLES],
    market: PublishMarket.US,
    language: OutputLanguage.EN,
    scheduleFrequency: IntelScheduleFrequency.DAILY,
    scheduleTimes: ['08:00'],
    scheduleWeekdays: [],
    collectNews: true,
    collectSocial: true,
  }

  it('每个到期时刻一个热点资讯批次与一个爆款内容批次，key 含日期与时刻', () => {
    const [news, social] = buildScheduledCollections(slot, topic)
    expect(news).toMatchObject({
      scheduleKey: '2026-01-01-0800-t1-news',
      kind: IntelCollectionKind.NEWS,
      topicId: 't1',
      hashtags: [],
      placements: [],
      market: PublishMarket.US,
      language: OutputLanguage.EN,
    })
    expect(news!.keywords).toHaveLength(INTEL_MAX_KEYWORDS)
    expect(social).toMatchObject({
      scheduleKey: '2026-01-01-0800-t1-social',
      kind: IntelCollectionKind.SOCIAL,
      hashtags: ['#camping'],
      placements: [SocialPlacement.TIKTOK_FEED],
      analysisAspects: [VideoAnalysisAspect.PACING],
      searchStrategies: [SocialSearchStrategy.ROTATE_ANGLES],
    })
  })

  it('按勾选的采集内容建批次', () => {
    expect(
      buildScheduledCollections(slot, { ...topic, collectNews: false }).map(item => item.kind),
    ).toEqual([IntelCollectionKind.SOCIAL])
    expect(
      buildScheduledCollections(slot, { ...topic, collectSocial: false }).map(item => item.kind),
    ).toEqual([IntelCollectionKind.NEWS])
  })

  it('没有关键词时热点资讯用 Hashtag 正文，没有版位时不建爆款内容批次', () => {
    const inputs = buildScheduledCollections(slot, { ...topic, keywords: [], placements: [] })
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

  const seedTopic = (name: string, overrides: Partial<IntelTopicEntity> = {}): IntelTopicEntity =>
    topics.seed(topicRow(name, { createdAt: LONG_AGO, ...overrides }))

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

  it('到期时刻创建两个批次，补跑窗口内的后续检查复用已有批次', async () => {
    const acme = seedTopic('户外储能', { keywords: ['户外电源'] })
    const service = serviceWith()

    const result = await service.run(AT_0800)
    const later = await service.run(new Date('2026-01-01T01:00:00.000Z'))

    expect(result.firedAt).toBe(AT_0800.toISOString())
    expect(later.collectionIds).toEqual(result.collectionIds)
    expect(collections.all()).toHaveLength(2)
    const byKind = new Map(collections.all().map(row => [row.kind, row]))
    expect(byKind.get(IntelCollectionKind.NEWS)).toMatchObject({
      trigger: IntelTrigger.SCHEDULE,
      scheduleKey: `2026-01-01-0800-${acme.id}-news`,
      keywords: ['户外电源'],
      collector: IntelCollector.CRAWLER,
    })
    expect(byKind.get(IntelCollectionKind.SOCIAL)).toMatchObject({
      scheduleKey: `2026-01-01-0800-${acme.id}-social`,
      placements: acme.placements,
      collector: IntelCollector.AGENT,
    })
  })

  it('仍在采集中的批次重新投递，已结束的批次不再处理', async () => {
    seedTopic('户外储能', { collectSocial: false })
    const service = serviceWith()
    await service.run(AT_0800)
    const add = jest.spyOn(queue, 'add')
    add.mockClear()

    await service.run(new Date('2026-01-01T00:05:00.000Z'))
    expect(add).toHaveBeenCalledTimes(1)

    const [batch] = collections.all()
    await collections.update({ id: batch!.id }, { status: IntelCollectionStatus.COMPLETED })
    add.mockClear()
    const result = await service.run(new Date('2026-01-01T00:10:00.000Z'))
    expect(add).not.toHaveBeenCalled()
    expect(result.collectionIds).toEqual([batch!.id])
  })

  it('超过补跑窗口或配置创建前的时刻不补跑', async () => {
    seedTopic('迟到的检查')
    seedTopic('新建的配置', { createdAt: new Date('2026-01-01T00:10:00.000Z') })
    const service = serviceWith()
    expect((await service.run(new Date('2026-01-01T02:30:00.000Z'))).collectionIds).toEqual([])
    const fresh = await service.run(new Date('2026-01-01T00:15:00.000Z'))
    expect(collections.all().map(row => row.topicId)).not.toContain(
      topics.all().find(row => row.name === '新建的配置')!.id,
    )
    expect(fresh.collectionIds).toHaveLength(2)
  })

  it('停用、仅手动与非执行日的配置不派发', async () => {
    seedTopic('Old', { enabled: false })
    seedTopic('手动', { scheduleFrequency: IntelScheduleFrequency.MANUAL })
    seedTopic('每周一', {
      scheduleFrequency: IntelScheduleFrequency.WEEKLY,
      scheduleWeekdays: [1],
    })
    const weekdays = seedTopic('工作日', { scheduleFrequency: IntelScheduleFrequency.WEEKDAYS })
    await serviceWith().run(AT_0800)
    expect(new Set(collections.all().map(row => row.topicId))).toEqual(new Set([weekdays.id]))
  })

  it('一天多个时刻分别建批次', async () => {
    const topic = seedTopic('户外储能', { scheduleTimes: ['08:00', '08:30'], collectSocial: false })
    const service = serviceWith()
    await service.run(AT_0800)
    await service.run(new Date('2026-01-01T00:30:00.000Z'))
    expect(collections.all().map(row => row.scheduleKey)).toEqual([
      `2026-01-01-0800-${topic.id}-news`,
      `2026-01-01-0830-${topic.id}-news`,
    ])
  })

  it('逐企业读取采集配置，单个空间失败时仍把其他空间的任务投递给原企业', async () => {
    const second = '00000000-0000-4000-8000-000000000002'
    seedTopic('户外储能')
    const find = topics.find.bind(topics)
    const visits: (string | undefined)[] = []
    jest.spyOn(topics, 'find').mockImplementation(async options => {
      visits.push(currentWorkspaceId())
      if (currentWorkspaceId() === WORKSPACE_ID) throw new Error('first unavailable')
      return find(options)
    })
    const service = serviceWith({}, [WORKSPACE_ID, second])
    await expect(service.run(AT_0800)).rejects.toThrow('first unavailable')
    expect(visits).toEqual([WORKSPACE_ID, second])
    expect(collections.all().map(row => row.profileId)).toEqual([second, second])
    expect(queue.jobs.map(item => item.data)).toEqual([
      expect.objectContaining({ workspaceId: second }),
      expect.objectContaining({ workspaceId: second }),
    ])
    expect(currentWorkspaceId()).toBeUndefined()
  })

  it('一个批次下发失败不影响另一个，随后抛出', async () => {
    seedTopic('户外储能')
    queue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(serviceWith().run(AT_0800)).rejects.toThrow('redis down')
    expect(collections.all()).toHaveLength(2)
    expect(queue.jobs).toHaveLength(1)
  })

  it('启动时移除旧的每日触发器，按开关注册或移除每分钟检查', async () => {
    await serviceWith().onApplicationBootstrap()
    expect(queue.removeJobScheduler).toHaveBeenCalledWith('intel-daily')
    expect(queue.removeJobScheduler).toHaveBeenCalledWith(INTEL_SCHEDULER_ID)

    await serviceWith({ INTEL_SCHEDULE_ENABLED: true }).onApplicationBootstrap()
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      INTEL_SCHEDULER_ID,
      { pattern: '* * * * *' },
      { name: 'intel-schedule', data: {}, opts: TICK_JOB_OPTIONS },
    )
    expect(TICK_JOB_OPTIONS).toMatchObject({ attempts: 1, removeOnComplete: true })
  })

  it('状态给出最早的下一次执行时间与参与定时的配置数', async () => {
    seedTopic('早班', { scheduleTimes: ['09:00'] })
    seedTopic('晚班', { scheduleTimes: ['20:00'] })
    seedTopic('手动', { scheduleFrequency: IntelScheduleFrequency.MANUAL })
    const closed = await serviceWith().getStatus(AT_0800)
    expect(closed).toMatchObject({ enabled: false, nextRunAt: null, scheduledTopicCount: 2 })

    const service = serviceWith({ INTEL_SCHEDULE_ENABLED: true })
    await service.run(new Date('2026-01-01T01:00:10.000Z'))
    const status = await service.getStatus(AT_0800)
    expect(status).toMatchObject({
      enabled: true,
      timezone: 'Asia/Shanghai',
      nextRunAt: '2026-01-01T01:00:00.000Z',
      scheduledTopicCount: 2,
    })
    expect(status.lastRunAt).not.toBeNull()
  })

  it('配置的下一次执行时间：总开关关闭、停用或仅手动时为空', () => {
    const topic = topicRow('户外储能') as IntelTopicEntity
    expect(serviceWith().nextRunOf(topic, AT_0800)).toBeNull()
    const service = serviceWith({ INTEL_SCHEDULE_ENABLED: true })
    expect(service.nextRunOf(topic, AT_0800)?.toISOString()).toBe('2026-01-02T00:00:00.000Z')
    expect(service.nextRunOf({ ...topic, enabled: false }, AT_0800)).toBeNull()
    expect(
      service.nextRunOf({ ...topic, scheduleFrequency: IntelScheduleFrequency.MANUAL }, AT_0800),
    ).toBeNull()
  })
})
