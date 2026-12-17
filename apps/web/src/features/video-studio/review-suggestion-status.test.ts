/**
 * @file 审核建议处理状态测试
 * @description 验证按建议自带的键读写状态、待处理不保存、按状态统计未处理与已忽略的建议。
 */
import { describe, expect, it } from 'vitest'
import {
  outstandingSuggestions,
  suggestionKey,
  suggestionStatusOf,
  SuggestionStatus,
  updateSuggestionStatuses,
} from './review-suggestion-status'
import type { ScriptSuggestion } from './script-review'

const a: ScriptSuggestion = {
  key: 'issue-0',
  group: 'materials',
  label: '素材 · S1',
  detail: '补充夜景',
  shotNumbers: [1],
}
const b: ScriptSuggestion = {
  key: 'issue-1',
  group: 'script',
  label: '剧本',
  detail: '精简结尾',
  shotNumbers: [],
}
const c: ScriptSuggestion = {
  key: 'issue-2',
  group: 'camera',
  label: '运镜',
  detail: '平移',
  shotNumbers: [2],
}

describe('审核建议处理状态', () => {
  it('使用建议自带的键，与分镜定位和正文无关', () => {
    const edited: ScriptSuggestion = { ...a, detail: '补充日景', shotNumbers: [3] }
    expect(suggestionKey(a)).toBe('issue-0')
    expect(suggestionKey(edited)).toBe('issue-0')
  })

  it('标记与恢复：待处理不保存，统计未处理与已忽略', () => {
    let statuses = updateSuggestionStatuses({}, [suggestionKey(a)], SuggestionStatus.DONE)
    statuses = updateSuggestionStatuses(statuses, [suggestionKey(b)], SuggestionStatus.IGNORED)
    expect(statuses).toEqual({ 'issue-0': 'done', 'issue-1': 'ignored' })
    expect(suggestionStatusOf(statuses, a)).toBe('done')
    expect(suggestionStatusOf(statuses, c)).toBe('pending')
    expect(outstandingSuggestions([a, b, c], statuses)).toEqual({ pending: [c], ignored: [b] })
    const restored = updateSuggestionStatuses(
      statuses,
      [suggestionKey(a)],
      SuggestionStatus.PENDING,
    )
    expect(Object.keys(restored)).toEqual([suggestionKey(b)])
  })
})
