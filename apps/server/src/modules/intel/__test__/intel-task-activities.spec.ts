/**
 * @file 情报中心任务动态测试
 * @description 覆盖采集批次、爆款规律总结与画像推断在运行中、成功、失败时的状态、key 与说明。
 */
import {
  AudiencePersonaStatus,
  IntelCollectionKind,
  IntelCollectionStatus,
  SocialPlacement,
  TaskActivityKind,
  TaskActivityState,
  TrendSummaryStatus,
} from '@knowframe/shared'
import {
  type CollectionTaskRow,
  collectionTask,
  type PersonaTaskRow,
  personaTask,
  trendSummaryTask,
} from '../overview/intel-task-activities'

const collection = (overrides: Partial<CollectionTaskRow> = {}): CollectionTaskRow => ({
  id: 'c1',
  kind: IntelCollectionKind.SOCIAL,
  status: IntelCollectionStatus.COLLECTING,
  keywords: ['三通阀', '控制阀'],
  hashtags: ['valve', 'pump'],
  itemCount: 0,
  newItemCount: 0,
  error: null,
  summaryStatus: TrendSummaryStatus.NONE,
  summaryAttempt: 0,
  summaryError: null,
  createdAt: new Date('2026-12-08T01:00:00Z'),
  updatedAt: new Date('2026-12-08T01:10:00Z'),
  ...overrides,
})

const persona = (overrides: Partial<PersonaTaskRow> = {}): PersonaTaskRow => ({
  id: 'p1',
  placement: SocialPlacement.TIKTOK_FEED,
  market: 'us',
  language: null,
  status: AudiencePersonaStatus.GENERATING,
  error: null,
  createdAt: new Date('2026-12-08T01:00:00Z'),
  updatedAt: new Date('2026-12-08T01:10:00Z'),
  ...overrides,
})

describe('intel task activities', () => {
  it('采集中与校验中都算运行中，说明带前 3 个检索词', () => {
    const collecting = collectionTask(collection())
    expect(collecting).toMatchObject({
      key: 'intel-collection-c1',
      kind: TaskActivityKind.INTEL_COLLECTION,
      state: TaskActivityState.RUNNING,
      targetId: 'c1',
      title: '爆款内容采集',
      description: '三通阀、控制阀、valve · 采集中',
    })
    expect(
      collectionTask(collection({ status: IntelCollectionStatus.REVIEWING })).description,
    ).toContain('Bot 校验中')
  })

  it('完成时带数量，失败时带截断的原因', () => {
    expect(
      collectionTask(
        collection({ status: IntelCollectionStatus.COMPLETED, itemCount: 12, newItemCount: 5 }),
      ),
    ).toMatchObject({
      state: TaskActivityState.SUCCEEDED,
      description: '三通阀、控制阀、valve · 已完成，共 12 条（新增 5）',
    })
    const failed = collectionTask(
      collection({ status: IntelCollectionStatus.FAILED, error: '超时'.repeat(50) }),
    )
    expect(failed.state).toBe(TaskActivityState.FAILED)
    expect(failed.description).toMatch(/失败：(超时)+…$/)
  })

  it('没有提交过总结时不算任务，key 带总结次数', () => {
    expect(trendSummaryTask(collection())).toBeNull()
    expect(
      trendSummaryTask(
        collection({ summaryStatus: TrendSummaryStatus.GENERATING, summaryAttempt: 2 }),
      ),
    ).toMatchObject({ key: 'trend-summary-c1-2', state: TaskActivityState.RUNNING })
    expect(
      trendSummaryTask(collection({ summaryStatus: TrendSummaryStatus.FAILED, summaryError: null }))
        ?.description,
    ).toContain('失败：未知原因')
  })

  it('画像说明带版位、市场与语言', () => {
    expect(personaTask(persona())).toMatchObject({
      key: 'audience-persona-p1',
      state: TaskActivityState.RUNNING,
      description: 'TikTok 信息流 · 美国 · 推断中',
    })
    expect(
      personaTask(persona({ status: AudiencePersonaStatus.COMPLETED, language: 'en' })),
    ).toMatchObject({ state: TaskActivityState.SUCCEEDED })
  })
})
