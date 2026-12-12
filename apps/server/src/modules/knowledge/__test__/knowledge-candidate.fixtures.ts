/**
 * @file 入库审批测试数据
 * @description 构造入库候选实体、评分表与 Agent 评估的测试样例，供知识库模块的单元测试共用。
 */
import {
  type KnowledgeAssessment,
  KnowledgeAssessmentRecommendation,
  KnowledgeCandidateSource,
  KnowledgeCandidateStatus,
  KnowledgeEntryKind,
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
} from '@knowframe/shared'
import type { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'

export const SCORECARD: Scorecard = {
  subject: ScorecardSubject.INTEL_COLLECTION,
  verdict: ScorecardVerdict.REVISE,
  score: 64,
  dimensions: [{ key: 'relevance', label: '相关性', score: 6, comment: '部分资料偏题' }],
  issues: [
    {
      type: '来源失效',
      severity: ScorecardIssueSeverity.HIGH,
      description: '链接无法打开',
      ref: '[2]',
    },
  ],
  summary: '整体可用，个别来源需复核',
  reviewer: { id: 'mock-intel-collection', label: '模拟情报采集校验 bot' },
  reviewedAt: '2026-01-01T00:00:00.000Z',
}

export const ASSESSMENT: KnowledgeAssessment = {
  recommendation: KnowledgeAssessmentRecommendation.ACCEPT,
  score: 80,
  reasons: ['来源可靠'],
  suggestedTitle: '更好的标题',
  engine: 'mock',
  assessedAt: '2026-01-01T00:00:00.000Z',
}

export const OWNER_PROFILE_ID = '00000000-0000-4000-8000-0000000000e1'

export function candidateRow(
  overrides: Partial<KnowledgeCandidateEntity> = {},
): Partial<KnowledgeCandidateEntity> {
  return {
    source: KnowledgeCandidateSource.INTEL,
    sourceRef: 'item-1',
    sourceKey: 'intel:hash-1',
    kind: KnowledgeEntryKind.SOURCE,
    title: '原标题',
    content: '智能手表市场持续增长。',
    sourceUrl: 'https://example.com/a',
    category: 'industry',
    profileId: OWNER_PROFILE_ID,
    metadata: { contentHash: 'hash-1' },
    scorecard: SCORECARD,
    status: KnowledgeCandidateStatus.ASSESSING,
    assessment: null,
    assessError: null,
    assessAttempt: 1,
    decision: null,
    decidedBy: null,
    decisionNote: null,
    decidedAt: null,
    entryId: null,
    ...overrides,
  }
}
