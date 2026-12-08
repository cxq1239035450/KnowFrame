/**
 * @file 知识库首页概览测试
 * @description 验证知识库概览的核心数字、待审批与评估失败事项，以及只把已有结论的候选列为审批动态。
 */
import {
  AppSection,
  DashboardTodoLevel,
  KnowledgeAssessmentRecommendation,
  KnowledgeCandidateDecision,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  ScorecardSubject,
  ScorecardVerdict,
} from '@knowframe/shared'
import { type KnowledgeOverviewStats, toKnowledgeOverview } from '../overview/knowledge-overview'

function stats(overrides: Partial<KnowledgeOverviewStats> = {}): KnowledgeOverviewStats {
  return {
    entryCount: 10,
    pendingCount: 0,
    assessingCount: 0,
    failedCount: 0,
    recentDecisions: [],
    versionTrend: [{ date: '2026-12-07', value: 3 }],
    ...overrides,
  }
}

describe('toKnowledgeOverview', () => {
  it('没有待审批时不列事项', () => {
    const overview = toKnowledgeOverview(stats())
    expect(overview.metrics.map(item => [item.key, item.value, item.hint])).toEqual([
      ['knowledge.entries', 10, '近 7 天入库 3 个版本'],
      ['knowledge.pendingCandidates', 0, null],
    ])
    expect(overview.todos).toEqual([])
  })

  it('列出待审批、双审分歧与评估失败事项并输出双审分布', () => {
    const overview = toKnowledgeOverview(
      stats({
        pendingCount: 2,
        assessingCount: 1,
        failedCount: 2,
        pendingCandidates: [
          {
            id: 'c1',
            title: '高分一致候选',
            source: KnowledgeCandidateSource.INTEL,
            kind: KnowledgeEntryKind.SOURCE,
            assessment: {
              recommendation: KnowledgeAssessmentRecommendation.ACCEPT,
              score: 88,
              reasons: ['高质量'],
              suggestedTitle: null,
              engine: 'mock',
              assessedAt: '2026-12-07T00:00:00.000Z',
            },
            scorecard: {
              subject: ScorecardSubject.INTEL_COLLECTION,
              verdict: ScorecardVerdict.PASS,
              score: 85,
              dimensions: [{ key: 'relevance', label: '相关性', score: 8, comment: '好' }],
              issues: [],
              summary: '合格',
              reviewer: { id: 'bot', label: 'Bot' },
              reviewedAt: '2026-12-07T00:00:00.000Z',
            },
          },
          {
            id: 'c2',
            title: '分歧候选',
            source: KnowledgeCandidateSource.INTEL,
            kind: KnowledgeEntryKind.SOURCE,
            assessment: {
              recommendation: KnowledgeAssessmentRecommendation.REJECT,
              score: 35,
              reasons: ['偏离主题'],
              suggestedTitle: null,
              engine: 'mock',
              assessedAt: '2026-12-07T00:00:00.000Z',
            },
            scorecard: {
              subject: ScorecardSubject.INTEL_COLLECTION,
              verdict: ScorecardVerdict.PASS,
              score: 88,
              dimensions: [{ key: 'relevance', label: '相关性', score: 9, comment: '好' }],
              issues: [],
              summary: '合格',
              reviewer: { id: 'bot', label: 'Bot' },
              reviewedAt: '2026-12-07T00:00:00.000Z',
            },
          },
        ],
      }),
    )
    expect(overview.metrics[1]?.hint).toBe('另有 1 条评估中')
    expect(overview.candidateAudit).toEqual({
      pendingTotal: 2,
      consensusApprove: 1,
      consensusReject: 0,
      conflict: 1,
      normalReview: 0,
    })
    expect(overview.todos.map(item => [item.label, item.level, item.section])).toEqual([
      [
        '1 条入库候选存在 Bot 与评估分歧或评分异常',
        DashboardTodoLevel.WARNING,
        AppSection.KNOWLEDGE_APPROVALS,
      ],
      ['2 条入库候选待审批', DashboardTodoLevel.WARNING, AppSection.KNOWLEDGE_APPROVALS],
      ['2 条入库候选 Agent 评估失败', DashboardTodoLevel.ERROR, AppSection.KNOWLEDGE_APPROVALS],
    ])
  })

  it('审批动态区分通过与驳回，跳过没有结论的候选', () => {
    const overview = toKnowledgeOverview(
      stats({
        recentDecisions: [
          {
            id: 'k1',
            title: '露营装备卖点',
            decision: KnowledgeCandidateDecision.APPROVE,
            decidedAt: new Date('2026-12-07T00:00:00.000Z'),
          },
          { id: 'k2', title: '未审批', decision: null, decidedAt: null },
          {
            id: 'k3',
            title: '过时资讯',
            decision: KnowledgeCandidateDecision.REJECT,
            decidedAt: new Date('2026-12-06T00:00:00.000Z'),
          },
        ],
      }),
    )
    expect(overview.activities.map(item => [item.id, item.section, item.title])).toEqual([
      ['knowledge-decision-k1', AppSection.KNOWLEDGE, '入库审批通过'],
      ['knowledge-decision-k3', AppSection.KNOWLEDGE_APPROVALS, '入库审批驳回'],
    ])
  })
})
