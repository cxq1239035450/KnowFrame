/**
 * @file 视频审核建议整理测试
 * @description 验证问题分组、处理标记键（按评分表原始序号）、选取建议、镜头范围和时间定位，以及无分镜定位和旧版审核兼容。
 */
import { type Scorecard, VIDEO_MAX_REVISION_NOTE } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  revisionScope,
  scriptSuggestions,
  selectedSuggestions,
  suggestionText,
} from './script-review'

const review: Scorecard = {
  subject: 'video-script',
  score: 61,
  reviewer: { id: 'bot', label: 'Bot' },
  reviewedAt: '2026-12-13T00:00:00.000Z',
  verdict: 'revise',
  summary: '请补充素材并调整运镜',
  dimensions: [{ key: 'camera', label: '运镜', score: 6, comment: '第二镜改为平移' }],
  issues: [
    { type: '素材', ref: 'K1', description: '请补充出厂编号', severity: 'medium' },
    { type: '运镜', ref: '[S2]', description: '保持水平移动', severity: 'high' },
    { type: '剧本', ref: null, description: '精简结尾', severity: 'low' },
  ],
}

describe('视频生成前审核意见', () => {
  it('优先展示严重问题，仅带入选中的建议并保留分镜时间与资料来源', () => {
    const suggestions = scriptSuggestions(review, [
      { startSec: 0, endSec: 2.5, visual: '产品全景', caption: '' },
      { startSec: 2.5, endSec: 5, visual: '铭牌', caption: '' },
    ])
    expect(selectedSuggestions(suggestions, [1, 0]).map(suggestionText)).toEqual([
      '【运镜 · 第 2 镜（2.5s–5s）】保持水平移动',
      '【素材 · K1】请补充出厂编号',
    ])
    // 排序后仍按评分表中的原始序号标记
    expect(suggestions.map(item => item.key)).toEqual(['issue-1', 'issue-0', 'issue-2'])
    expect(selectedSuggestions(suggestions, [])).toEqual([])
    expect(selectedSuggestions(suggestions, [0, 1], 'materials').map(suggestionText)).toEqual([
      '【素材 · K1】请补充出厂编号',
    ])
    expect(revisionScope(selectedSuggestions(suggestions, [0, 1], 'camera'), 2)).toEqual({
      shotNumbers: [2],
      hint: null,
    })
    expect(selectedSuggestions(suggestions, [0, 1], 'script')).toEqual([])
  })

  it('没有具体问题时允许用户从需修改的维度评论中选择，合格时不虚构建议', () => {
    const card = { ...review, issues: [] }
    expect(scriptSuggestions(card, [])).toEqual([
      { key: 'dim-camera', label: '运镜', detail: '第二镜改为平移', group: 'camera', shotNumbers: [] },
    ])
    expect(scriptSuggestions({ ...card, dimensions: [] }, []).map(item => item.key)).toEqual([
      'summary',
    ])
    expect(scriptSuggestions({ ...card, verdict: 'pass' }, [])).toEqual([])
  })

  it('超长建议交给用户精简，缺失的分镜不编造时间', () => {
    const description = '文'.repeat(VIDEO_MAX_REVISION_NOTE)
    const card: Scorecard = {
      ...review,
      issues: [{ type: '剧本', description, ref: 'S4', severity: 'high' }],
    }
    const suggestions = scriptSuggestions(card, [])
    expect(suggestions.map(suggestionText)).toEqual(['【剧本 · S4】' + description])
    expect(revisionScope(suggestions, 2)).toMatchObject({
      shotNumbers: [1, 2],
      hint: expect.stringContaining('全部'),
    })
  })

  it('多个建议中的镜头范围合并去重，不把全局建议无条件扩展到其他分镜', () => {
    const shots = Array.from({ length: 6 }, (_, i) => ({
      startSec: i,
      endSec: i + 1,
      visual: '',
      caption: '',
    }))
    const issues = ['S2–S4', '[S3]、S5', null].map(ref => ({
      type: '运镜',
      severity: 'medium' as const,
      description: '镜头平稳',
      ref,
    }))
    const suggestions = scriptSuggestions({ ...review, issues }, shots)
    expect(revisionScope(suggestions, shots.length)).toEqual({
      shotNumbers: [2, 3, 4, 5],
      hint: expect.stringContaining('部分建议'),
    })
  })

  it('旧版警告保留原文，只有素材问题归到素材组，旧剧本意见仍可选择', () => {
    const issues = ['实拍素材缺失', '开头钩子', '机位不清'].map(type => ({
      type,
      severity: 'low' as const,
      description: '调整',
      ref: null,
    }))
    expect(scriptSuggestions({ ...review, issues }, []).map(item => item.group)).toEqual([
      'materials',
      'script',
      'camera',
    ])
  })
})
