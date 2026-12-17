/**
 * @file 生成前审核总分与结论测试
 * @description 验证总分按维度平均分换算为百分制，结论按合格线、不合格线、无法生成的维度分与高严重度问题计算，并替换 bot 自行给出的取值。
 */
import {
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
} from '@knowframe/shared'
import { scoreScriptReview } from '../studio/script-review-verdict'

const card = (
  scores: [number, number, number],
  severities: ScorecardIssueSeverity[] = [],
): Scorecard => ({
  subject: ScorecardSubject.VIDEO_SCRIPT,
  verdict: ScorecardVerdict.FAIL,
  score: 39,
  dimensions: (['materials', 'script', 'camera'] as const).map((key, index) => ({
    key,
    label: key,
    score: scores[index]!,
    comment: '',
  })),
  issues: severities.map(severity => ({ type: '剧本', severity, description: '问题', ref: null })),
  summary: '',
  reviewer: { id: 'rakazo', label: 'Rakazo' },
  reviewedAt: '2026-01-01T00:00:00.000Z',
})

describe('scoreScriptReview', () => {
  it('总分为维度平均分换算的百分制，忽略 bot 给出的总分', () => {
    expect(scoreScriptReview(card([7, 8, 8])).score).toBe(77)
    expect(scoreScriptReview(card([5, 4, 6])).score).toBe(50)
  })

  it('总分达到 75 且没有高严重度问题时合格，即使 bot 判为不合格', () => {
    const result = scoreScriptReview(
      card([7, 8, 8], [ScorecardIssueSeverity.MEDIUM, ScorecardIssueSeverity.LOW]),
    )
    expect(result).toMatchObject({ score: 77, verdict: ScorecardVerdict.PASS })
  })

  it('总分达标但有高严重度问题时需修改', () => {
    expect(scoreScriptReview(card([8, 8, 8], [ScorecardIssueSeverity.HIGH])).verdict).toBe(
      ScorecardVerdict.REVISE,
    )
  })

  it('总分在 50 到 75 之间时需修改，恰好 50 不算不合格', () => {
    expect(scoreScriptReview(card([7, 7, 7])).verdict).toBe(ScorecardVerdict.REVISE)
    expect(scoreScriptReview(card([5, 5, 5])).verdict).toBe(ScorecardVerdict.REVISE)
  })

  it('总分低于 50 或任一维度不高于 2 分（无法生成）时不合格', () => {
    expect(scoreScriptReview(card([4, 5, 5])).verdict).toBe(ScorecardVerdict.FAIL)
    expect(scoreScriptReview(card([2, 9, 9])).verdict).toBe(ScorecardVerdict.FAIL)
  })

  it('保留 bot 的维度评语、问题与总结', () => {
    const input = card([7, 7, 7], [ScorecardIssueSeverity.LOW])
    const result = scoreScriptReview({ ...input, summary: '补充侧面图' })
    expect(result.dimensions).toEqual(input.dimensions)
    expect(result.issues).toEqual(input.issues)
    expect(result.summary).toBe('补充侧面图')
  })
})
