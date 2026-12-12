/**
 * @file 入库候选双审结论与批量审批测试
 * @description 覆盖双审结论的四种分级与评估未完成、机器标题拆分、批量计划（跳过非待审批与有分歧的候选）、批量结果汇总与“下一条”查找。
 */
import {
  type KnowledgeAssessment,
  type KnowledgeCandidate,
  type Scorecard,
  ScorecardSubject,
  type ScorecardVerdict,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  describeDualReview,
  findNextCandidateId,
  planBatchDecision,
  splitCandidateTitle,
  summarizeBatchResult,
} from './candidate-review'

function scorecard(score: number, verdict: ScorecardVerdict): Scorecard {
  return {
    subject: Object.values(ScorecardSubject)[0] ?? 'intel-collection',
    verdict,
    score,
    dimensions: [{ key: 'a', label: '维度', score: Math.round(score / 10), comment: '' }],
    issues:
      verdict === 'pass' ? [] : [{ type: '问题', severity: 'low', description: '说明', ref: null }],
    summary: '',
    reviewer: { id: 'bot', label: 'bot' },
    reviewedAt: '2026-01-01T00:00:00.000Z',
  }
}

function assessment(
  score: number,
  recommendation: KnowledgeAssessment['recommendation'],
): KnowledgeAssessment {
  return {
    recommendation,
    score,
    reasons: ['理由'],
    suggestedTitle: null,
    engine: 'mock',
    assessedAt: '2026-01-01T00:00:00.000Z',
  }
}

type Row = Pick<KnowledgeCandidate, 'id' | 'status' | 'profileId' | 'assessment' | 'scorecard'>

function row(id: string, overrides: Partial<Row> = {}): Row {
  return {
    id,
    status: 'pending',
    profileId: '00000000-0000-4000-8000-0000000000e1',
    assessment: assessment(85, 'accept'),
    scorecard: scorecard(84, 'pass'),
    ...overrides,
  }
}

describe('describeDualReview', () => {
  it('两方高分一致时建议入库，并带上两方分数', () => {
    const review = describeDualReview(row('a'))
    expect(review).toMatchObject({
      label: '一致建议入库',
      tone: 'success',
      scores: 'Agent 85 · bot 84',
    })
  })

  it('结论冲突时为有分歧，并给出原因', () => {
    const review = describeDualReview(
      row('a', { assessment: assessment(30, 'reject'), scorecard: scorecard(86, 'pass') }),
    )
    expect(review.label).toBe('有分歧')
    expect(review.tone).toBe('warning')
    expect(review.reasons.length).toBeGreaterThan(0)
  })

  it('两方一致低分时为一致不建议，其余为需人工判断', () => {
    expect(
      describeDualReview(
        row('a', { assessment: assessment(35, 'reject'), scorecard: scorecard(40, 'fail') }),
      ).label,
    ).toBe('一致不建议')
    expect(
      describeDualReview(
        row('a', { assessment: assessment(72, 'accept'), scorecard: scorecard(68, 'revise') }),
      ).label,
    ).toBe('需人工判断')
  })

  it('还没有评估时显示评估未完成，只有一方分数', () => {
    const review = describeDualReview(row('a', { assessment: null }))
    expect(review).toMatchObject({ verdict: undefined, label: '评估未完成', scores: 'bot 84' })
    expect(describeDualReview(row('a', { assessment: null, scorecard: null })).scores).toBe('')
  })
})

describe('splitCandidateTitle', () => {
  it('三段以上的机器标题拆出前缀', () => {
    expect(splitCandidateTitle('阀门 · YouTube Shorts · 美国 · English 用户画像 v1')).toEqual({
      meta: '阀门 · YouTube Shorts · 美国',
      main: 'English 用户画像 v1',
    })
  })

  it('普通标题不拆分', () => {
    expect(splitCandidateTitle('视频分析：How a Ball Valve Works')).toEqual({
      meta: '',
      main: '视频分析：How a Ball Valve Works',
    })
    expect(splitCandidateTitle('甲 · 乙')).toEqual({ meta: '', main: '甲 · 乙' })
  })
})

describe('planBatchDecision', () => {
  const conflict = row('c', {
    assessment: assessment(30, 'reject'),
    scorecard: scorecard(86, 'pass'),
  })
  const approved = row('d', { status: 'approved' })

  it('批量通过跳过非待审批与有分歧的候选', () => {
    const plan = planBatchDecision([row('a'), conflict, approved], 'approve')
    expect(plan.targets).toEqual(['a'])
    expect(plan.skipped.map(item => item.id)).toEqual(['c', 'd'])
  })

  it('批量驳回只跳过非待审批的候选', () => {
    const plan = planBatchDecision([row('a'), conflict, approved], 'reject')
    expect(plan.targets).toEqual(['a', 'c'])
    expect(plan.skipped.map(item => item.id)).toEqual(['d'])
  })

  it('没有归属企业的候选不参与批量通过，但可以批量驳回', () => {
    const orphan = row('o', { profileId: null })
    const approve = planBatchDecision([row('a'), orphan], 'approve')
    expect(approve.targets).toEqual(['a'])
    expect(approve.skipped).toEqual([{ id: 'o', reason: '没有归属企业，只能驳回' }])
    expect(planBatchDecision([orphan], 'reject').targets).toEqual(['o'])
  })
})

describe('summarizeBatchResult', () => {
  it('汇总成功、失败与跳过数量，并附上第一条失败原因', () => {
    expect(summarizeBatchResult({ succeeded: ['a', 'b'], failed: [] })).toBe('成功 2 条，失败 0 条')
    expect(
      summarizeBatchResult({ succeeded: ['a'], failed: [{ id: 'b', error: '状态已变化' }] }, 2),
    ).toBe('成功 1 条，失败 1 条，跳过 2 条。失败原因：状态已变化')
  })
})

describe('findNextCandidateId', () => {
  const items = [
    { id: 'a', status: 'pending' as const },
    { id: 'b', status: 'approved' as const },
    { id: 'c', status: 'pending' as const },
  ]

  it('取当前之后的下一条待审批，末尾时回到前面', () => {
    expect(findNextCandidateId(items, 'a')).toBe('c')
    expect(findNextCandidateId(items, 'c')).toBe('a')
  })

  it('没有其他待审批时返回 undefined', () => {
    expect(findNextCandidateId([{ id: 'a', status: 'pending' }], 'a')).toBeUndefined()
    expect(findNextCandidateId([], 'a')).toBeUndefined()
  })
})
