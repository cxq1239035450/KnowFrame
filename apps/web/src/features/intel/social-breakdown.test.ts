/**
 * @file 爆款内容拆解展示工具测试
 * @description 覆盖查询 id 的去重、排序与数量上限，以及按内容 id 索引分析任务（忽略没有内容 id 的任务，同一条内容保留最新一个）。
 */
import { VIDEO_ANALYSIS_MAX_SOCIAL_IDS, type VideoAnalysis } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { indexBreakdowns, toBreakdownQueryIds } from './social-breakdown'

const analysis = (patch: Partial<VideoAnalysis>): VideoAnalysis =>
  ({
    id: 'a',
    socialVideoId: null,
    createdAt: '2026-05-01T00:00:00.000Z',
    ...patch,
  }) as VideoAnalysis

describe('toBreakdownQueryIds', () => {
  it('去重并排序，超过上限时截断', () => {
    expect(toBreakdownQueryIds(['b', 'a', 'b'])).toEqual(['a', 'b'])
    const many = Array.from({ length: VIDEO_ANALYSIS_MAX_SOCIAL_IDS + 5 }, (_, i) => `id${i}`)
    expect(toBreakdownQueryIds(many)).toHaveLength(VIDEO_ANALYSIS_MAX_SOCIAL_IDS)
  })
})

describe('indexBreakdowns', () => {
  it('按内容 id 索引，同一条内容保留最新的任务', () => {
    const index = indexBreakdowns([
      analysis({ id: 'old', socialVideoId: 'v1' }),
      analysis({ id: 'new', socialVideoId: 'v1', createdAt: '2026-05-02T00:00:00.000Z' }),
      analysis({ id: 'upload' }),
      analysis({ id: 'other', socialVideoId: 'v2' }),
    ])
    expect(index.get('v1')?.id).toBe('new')
    expect(index.get('v2')?.id).toBe('other')
    expect(index.size).toBe(2)
    expect(indexBreakdowns(undefined).size).toBe(0)
  })
})
