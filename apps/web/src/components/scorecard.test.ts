/**
 * @file bot 评分表展示配置测试
 * @description 覆盖校验状态推导、轮询判断、分数格式与颜色、问题排序与紧凑展示。
 */
import { type BotReview, type Scorecard, ScorecardVerdict } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  describeReviewCompact,
  formatDimensionScore,
  formatTotalScore,
  getBotReviewView,
  getDimensionDescription,
  getDimensionPercent,
  getDimensionStatus,
  isBotReviewActive,
  sortIssues,
  toCompletedReview,
  VERDICT_META,
} from './scorecard'

const SCORECARD: Scorecard = {
  subject: 'video-script',
  verdict: 'revise',
  score: 72,
  dimensions: [{ key: 'hook', label: '开头钩子', score: 6, comment: '略慢' }],
  issues: [
    { type: '表述', severity: 'low', description: 'a', ref: null },
    { type: '事实', severity: 'high', description: 'b', ref: '0:03' },
    { type: '节奏', severity: 'medium', description: 'c', ref: null },
  ],
  summary: '整体可用',
  reviewer: { id: 'rakazo-script', label: 'Rakazo 脚本 bot' },
  reviewedAt: '2026-01-01T00:00:00.000Z',
}

const review = (patch: Partial<BotReview>): BotReview => ({
  status: 'pending',
  scorecard: null,
  error: null,
  running: false,
  updatedAt: null,
  ...patch,
})

describe('getBotReviewView / isBotReviewActive', () => {
  it('按状态推导展示状态', () => {
    expect(getBotReviewView(review({}))).toBe('waiting')
    expect(getBotReviewView(review({ status: 'failed', error: 'x' }))).toBe('failed')
    expect(getBotReviewView(review({ status: 'completed', scorecard: SCORECARD }))).toBe(
      'completed',
    )
  })

  it('重新校验执行中时优先显示等待', () => {
    expect(getBotReviewView(review({ status: 'failed', error: 'x', running: true }))).toBe(
      'waiting',
    )
    expect(isBotReviewActive(review({ status: 'completed', running: true }))).toBe(true)
  })

  it('已完成或失败时不再轮询', () => {
    expect(isBotReviewActive(review({ status: 'completed', scorecard: SCORECARD }))).toBe(false)
    expect(isBotReviewActive(review({ status: 'failed' }))).toBe(false)
    expect(isBotReviewActive(review({ status: 'pending' }))).toBe(true)
  })
})

describe('分数展示', () => {
  it('格式化总分与维度分', () => {
    expect(formatTotalScore(72)).toBe('72/100')
    expect(formatDimensionScore(6)).toBe('6/10')
    expect(getDimensionPercent(7)).toBe(70)
  })

  it('按分数区间选择颜色', () => {
    expect(getDimensionStatus(9)).toBe('success')
    expect(getDimensionStatus(5)).toBe('normal')
    expect(getDimensionStatus(2)).toBe('exception')
  })

  it('每个结论都有标签，维度说明可按 key 查找', () => {
    Object.values(ScorecardVerdict).forEach(v => expect(VERDICT_META[v].label).toBeTruthy())
    expect(getDimensionDescription('video-script', 'script')).toContain('3 秒')
    expect(getDimensionDescription('video-script', 'materials')).toContain('AI 参考图')
    expect(getDimensionDescription('video-script', 'camera')).toContain('景别')
    expect(getDimensionDescription('video-script', 'unknown')).toBeNull()
  })
})

describe('sortIssues', () => {
  it('严重问题排在前面', () => {
    expect(sortIssues(SCORECARD.issues).map(issue => issue.severity)).toEqual([
      'high',
      'medium',
      'low',
    ])
  })
})

describe('describeReviewCompact', () => {
  it('已完成时显示结论与总分', () => {
    expect(describeReviewCompact(toCompletedReview(SCORECARD))).toEqual({
      label: '需修改',
      color: 'warning',
      score: 72,
    })
  })

  it('其他状态只显示状态文字', () => {
    expect(describeReviewCompact(review({})).label).toBe('待校验')
    expect(describeReviewCompact(review({ status: 'running', running: true })).label).toBe('校验中')
    expect(describeReviewCompact(review({ status: 'failed' })).label).toBe('校验失败')
  })
})
