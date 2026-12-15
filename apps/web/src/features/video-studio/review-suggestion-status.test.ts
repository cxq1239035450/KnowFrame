/**
 * @file 审核建议处理状态测试
 * @description 验证建议键稳定且区分分组与正文、存储内容损坏时回退为空、待处理不落盘、按状态统计未处理与已忽略的建议。
 */
import { describe, expect, it } from 'vitest'
import {
  outstandingSuggestions,
  parseSuggestionStatuses,
  suggestionKey,
  suggestionStatusOf,
  suggestionStorageKey,
  SuggestionStatus,
  updateSuggestionStatuses,
} from './review-suggestion-status'
import type { ScriptSuggestion } from './script-review'

const a: ScriptSuggestion = {
  group: 'materials',
  label: '素材 · S1',
  detail: '补充夜景',
  shotNumbers: [1],
}
const b: ScriptSuggestion = { group: 'script', label: '剧本', detail: '精简结尾', shotNumbers: [] }
const c: ScriptSuggestion = { group: 'camera', label: '运镜', detail: '平移', shotNumbers: [2] }

describe('审核建议处理状态', () => {
  it('同一建议的键稳定，分组或正文不同则键不同', () => {
    const moved: ScriptSuggestion = { ...a, shotNumbers: [3] }
    expect(suggestionKey(a)).toBe(suggestionKey(moved))
    expect(suggestionKey(a)).not.toBe(suggestionKey({ ...a, group: 'script' }))
    expect(suggestionKey(a)).not.toBe(suggestionKey({ ...a, detail: '补充日景' }))
    expect(suggestionKey(a)).toMatch(/^materials:/)
  })

  it('按任务与审核时间区分存储键', () => {
    expect(suggestionStorageKey('g1', '2026-01-01T00:00:00Z')).not.toBe(
      suggestionStorageKey('g1', '2026-01-02T00:00:00Z'),
    )
  })

  it('读取时校验，损坏或非法状态回退为空', () => {
    expect(parseSuggestionStatuses(null)).toEqual({})
    expect(parseSuggestionStatuses('{bad')).toEqual({})
    expect(parseSuggestionStatuses(JSON.stringify({ k: 'unknown' }))).toEqual({})
    expect(parseSuggestionStatuses(JSON.stringify({ k: 'done', j: 'ignored' }))).toEqual({
      k: 'done',
      j: 'ignored',
    })
  })

  it('标记与恢复：待处理不保存，统计未处理与已忽略', () => {
    let statuses = updateSuggestionStatuses({}, [suggestionKey(a)], SuggestionStatus.DONE)
    statuses = updateSuggestionStatuses(statuses, [suggestionKey(b)], SuggestionStatus.IGNORED)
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
