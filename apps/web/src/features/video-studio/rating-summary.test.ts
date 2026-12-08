/**
 * @file 评分汇总展示测试
 * @description 覆盖查询参数构造、均分与最强/最弱项格式化、分数分布与统计范围文案。
 */
import { describe, expect, it } from 'vitest'
import {
  buildDistribution,
  buildSummaryQuery,
  formatAverage,
  formatHighlight,
  summaryScopeLabel,
} from './rating-summary'

describe('buildSummaryQuery', () => {
  it('只包含已填写的条件', () => {
    expect(buildSummaryQuery({})).toEqual({})
    expect(
      buildSummaryQuery({ renderId: 'r', since: '2026-01-01T00:00:00.000Z', limit: 200 }),
    ).toEqual({ renderId: 'r', since: '2026-01-01T00:00:00.000Z', limit: 200 })
  })
})

describe('formatAverage / formatHighlight', () => {
  it('保留两位小数，空值显示占位符', () => {
    expect(formatAverage(3.456)).toBe('3.46')
    expect(formatAverage(4)).toBe('4')
    expect(formatAverage(null)).toBe('—')
    expect(formatHighlight({ key: 'hook', label: '开头吸引力', average: 2.5 })).toBe(
      '开头吸引力 2.5',
    )
    expect(formatHighlight(null)).toBe('—')
  })
})

describe('buildDistribution', () => {
  it('按 5 到 1 分排列并计算占比', () => {
    expect(buildDistribution({ '1': 1, '2': 0, '3': 1, '4': 0, '5': 2 })).toEqual([
      { score: 5, count: 2, percent: 50 },
      { score: 4, count: 0, percent: 0 },
      { score: 3, count: 1, percent: 25 },
      { score: 2, count: 0, percent: 0 },
      { score: 1, count: 1, percent: 25 },
    ])
  })

  it('没有评分时占比为 0', () => {
    expect(
      buildDistribution({ '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }).every(bar => bar.percent === 0),
    ).toBe(true)
  })
})

describe('summaryScopeLabel', () => {
  it('区分全部视频与单个视频', () => {
    expect(summaryScopeLabel({ render: null })).toBe('全部视频')
    expect(summaryScopeLabel({ render: { id: 'x', title: null, topic: '咖啡' } })).toBe('咖啡')
  })
})
