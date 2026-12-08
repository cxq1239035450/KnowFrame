/**
 * @file 情报中心首页概览测试
 * @description 验证情报概览的核心数字、失败事项过滤与采集批次动态的标题和描述。
 */
import {
  AppSection,
  DashboardTodoLevel,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelTrigger,
  ScorecardSubject,
  ScorecardVerdict,
} from '@knowframe/shared'
import { type IntelOverviewStats, toIntelOverview } from '../overview/intel-overview'

function stats(overrides: Partial<IntelOverviewStats> = {}): IntelOverviewStats {
  return {
    collectionCount: 3,
    itemCount: 20,
    socialVideoCount: 8,
    enabledTopicCount: 1,
    failedCollectionCount: 0,
    failedReviewCount: 0,
    failedSummaryCount: 0,
    failedPersonaCount: 0,
    recentCollections: [],
    itemTrend: [
      { date: '2026-12-06', value: 4 },
      { date: '2026-12-07', value: 1 },
    ],
    socialVideoTrend: [],
    ...overrides,
  }
}

describe('toIntelOverview', () => {
  it('输出核心数字与趋势', () => {
    const overview = toIntelOverview(stats())
    expect(overview.metrics.map(item => [item.key, item.value, item.hint])).toEqual([
      ['intel.collections', 3, null],
      ['intel.items', 20, '近 7 天 +5'],
      ['intel.socialVideos', 8, '近 7 天 +0'],
      ['intel.topics', 1, null],
    ])
    expect(overview.trends.map(item => item.key)).toEqual(['intel.items', 'intel.socialVideos'])
    expect(overview.todos).toEqual([])
  })

  it('只列出数量大于 0 的失败事项与评分表逻辑异常预警', () => {
    const overview = toIntelOverview(
      stats({
        failedReviewCount: 2,
        scorecards: [
          {
            subject: ScorecardSubject.INTEL_COLLECTION,
            verdict: ScorecardVerdict.PASS,
            score: 45,
            dimensions: [{ key: 'relevance', label: '相关性', score: 4, comment: '低' }],
            issues: [],
            summary: '异常评分表',
            reviewer: { id: 'bot', label: 'Bot' },
            reviewedAt: '2026-12-07T00:00:00.000Z',
          },
        ],
      }),
    )
    expect(overview.scorecardAudit).toEqual({
      total: 1,
      pass: 1,
      revise: 0,
      fail: 0,
      anomaly: 1,
    })
    expect(overview.todos).toEqual([
      {
        key: 'intel.failedReviews',
        section: AppSection.INTEL,
        label: '2 个采集批次 bot 校验失败',
        count: 2,
        level: DashboardTodoLevel.ERROR,
      },
      {
        key: 'intel.anomalousReviews',
        section: AppSection.INTEL,
        label: '1 个采集批次 Bot 评分表存在打分逻辑异常',
        count: 1,
        level: DashboardTodoLevel.WARNING,
      },
    ])
  })

  it('采集批次动态包含触发方式、关键词与结果', () => {
    const overview = toIntelOverview(
      stats({
        recentCollections: [
          {
            id: 'c1',
            kind: IntelCollectionKind.SOCIAL,
            trigger: IntelTrigger.SCHEDULE,
            keywords: ['露营'],
            hashtags: ['camping', 'outdoor', 'tent'],
            status: IntelCollectionStatus.COMPLETED,
            itemCount: 6,
            newItemCount: 2,
            createdAt: new Date('2026-12-07T00:00:00.000Z'),
          },
          {
            id: 'c2',
            kind: IntelCollectionKind.NEWS,
            trigger: IntelTrigger.MANUAL,
            keywords: [],
            hashtags: [],
            status: IntelCollectionStatus.FAILED,
            itemCount: 0,
            newItemCount: 0,
            createdAt: new Date('2026-12-06T00:00:00.000Z'),
          },
        ],
      }),
    )
    expect(overview.activities.map(item => [item.id, item.title, item.description])).toEqual([
      [
        'intel-collection-c1',
        '定时爆款内容采集',
        '露营、camping、outdoor · 已完成，共 6 条（新增 2）',
      ],
      ['intel-collection-c2', '热点资讯采集', '未填写关键词 · 采集失败'],
    ])
  })
})
