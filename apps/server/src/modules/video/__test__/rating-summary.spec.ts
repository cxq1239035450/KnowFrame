/**
 * @file 评分汇总测试
 * @description 验证各维度均分与分布、最强与最弱维度、高频标签排序、近期评语排序，以及结果符合共享 schema。
 */
import { VideoRatingSummarySchema } from '@knowframe/shared'
import { type RatingForSummary, summarizeRatings } from '../studio/rating-summary'

const rating = (overrides: Partial<RatingForSummary>): RatingForSummary => ({
  scores: { hook: 3, script: 3, visual: 3, audio: 3, pacing: 3 },
  tags: [],
  comment: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
})

describe('summarizeRatings', () => {
  it('没有评分时各维度均分为空，最强与最弱维度为空', () => {
    const summary = summarizeRatings([])
    expect(summary.count).toBe(0)
    expect(summary.criteria).toHaveLength(5)
    expect(summary.criteria.every(item => item.average === null && item.count === 0)).toBe(true)
    expect(summary.weakest).toBeNull()
    expect(summary.strongest).toBeNull()
    expect(VideoRatingSummarySchema.safeParse({ render: null, ...summary }).success).toBe(true)
  })

  it('计算均分（保留两位小数）、分布与最强最弱维度', () => {
    const summary = summarizeRatings([
      rating({ scores: { hook: 5, script: 4, visual: 2, audio: 3, pacing: 4 } }),
      rating({ scores: { hook: 4, script: 4, visual: 1, audio: 3, pacing: 5 } }),
      rating({ scores: { hook: 5, script: 3, visual: 2, audio: 3, pacing: 4 } }),
    ])
    const hook = summary.criteria.find(item => item.key === 'hook')
    expect(hook).toEqual({
      key: 'hook',
      label: '开头吸引力',
      count: 3,
      average: 4.67,
      distribution: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 2 },
    })
    expect(summary.weakest).toEqual({ key: 'visual', label: '画面与字幕', average: 1.67 })
    expect(summary.strongest).toEqual({ key: 'hook', label: '开头吸引力', average: 4.67 })
    expect(VideoRatingSummarySchema.safeParse({ render: null, ...summary }).success).toBe(true)
  })

  it('标签按次数倒序、同次数按名称排序，评语按时间倒序且忽略空白', () => {
    const summary = summarizeRatings([
      rating({ tags: ['节奏拖沓', '画质差'], comment: ' 早 ', createdAt: new Date('2026-01-01') }),
      rating({ tags: ['画质差', ' '], comment: '   ', createdAt: new Date('2026-01-03') }),
      rating({ tags: ['开头太慢'], comment: '晚', createdAt: new Date('2026-01-02') }),
    ])
    expect(summary.topTags[0]).toEqual({ tag: '画质差', count: 2 })
    expect(summary.topTags).toHaveLength(3)
    expect(summary.recentComments).toEqual([
      { comment: '晚', createdAt: '2026-01-02T00:00:00.000Z' },
      { comment: '早', createdAt: '2026-01-01T00:00:00.000Z' },
    ])
  })
})
