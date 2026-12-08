/**
 * @file 看板合并测试
 * @description 验证各模块概览合并后待处理事项按紧急程度排序、最近动态按时间倒序截取。
 */
import {
  AppSection,
  type DashboardOverview,
  DashboardTodoLevel,
  EMPTY_CANDIDATE_AUDIT,
  EMPTY_SCORECARD_AUDIT,
} from '@knowframe/shared'
import { mergeOverviews } from '../dashboard/merge-overviews'

function overview(
  section: AppSection,
  levels: DashboardTodoLevel[],
  times: string[],
): DashboardOverview {
  return {
    metrics: [{ key: `${section}.m`, section, label: 'm', value: 1, hint: null }],
    todos: levels.map((level, index) => ({
      key: `${section}.t${index}`,
      section,
      label: level,
      count: 1,
      level,
    })),
    activities: times.map(occurredAt => ({
      id: `${section}-${occurredAt}`,
      section,
      title: 't',
      description: 'd',
      occurredAt,
    })),
    trends: [],
    scorecardAudit: { ...EMPTY_SCORECARD_AUDIT, total: 2, pass: 1, anomaly: 1 },
    candidateAudit:
      section === AppSection.KNOWLEDGE
        ? { ...EMPTY_CANDIDATE_AUDIT, pendingTotal: 3, consensusApprove: 2, conflict: 1 }
        : EMPTY_CANDIDATE_AUDIT,
  }
}

describe('mergeOverviews', () => {
  it('合并并排序', () => {
    const merged = mergeOverviews(
      [
        overview(AppSection.INTEL, [DashboardTodoLevel.INFO], ['2026-12-05T00:00:00.000Z']),
        overview(
          AppSection.KNOWLEDGE,
          [DashboardTodoLevel.WARNING, DashboardTodoLevel.ERROR],
          ['2026-12-07T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
        ),
      ],
      2,
    )
    expect(merged.metrics.map(item => item.section)).toEqual([
      AppSection.INTEL,
      AppSection.KNOWLEDGE,
    ])
    expect(merged.todos.map(item => item.level)).toEqual([
      DashboardTodoLevel.ERROR,
      DashboardTodoLevel.WARNING,
      DashboardTodoLevel.INFO,
    ])
    expect(merged.activities.map(item => item.occurredAt)).toEqual([
      '2026-12-07T00:00:00.000Z',
      '2026-12-06T00:00:00.000Z',
    ])
    expect(merged.scorecardAudit).toEqual({
      total: 4,
      pass: 2,
      revise: 0,
      fail: 0,
      anomaly: 2,
    })
    expect(merged.candidateAudit).toEqual({
      pendingTotal: 3,
      consensusApprove: 2,
      consensusReject: 0,
      conflict: 1,
      normalReview: 0,
    })
  })
})
