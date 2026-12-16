/**
 * @file 首页派发任务快捷模板测试
 * @description 覆盖模板配置的完整性（key 唯一、分组存在、都有待填参数或可直接发送、有外部副作用的模板标为需确认）与欢迎页常用模板。
 */
import { AssistantToolTier } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  FEATURED_SHORTCUT_KEYS,
  featuredShortcuts,
  TASK_SHORTCUT_GROUPS,
  TASK_SHORTCUTS,
} from './assistant-shortcuts'

describe('TASK_SHORTCUTS', () => {
  it('key 唯一，分组都有定义，每组至少一条', () => {
    const keys = TASK_SHORTCUTS.map(item => item.key)
    expect(new Set(keys).size).toBe(keys.length)
    const groups = new Set(TASK_SHORTCUT_GROUPS.map(group => group.key))
    expect(TASK_SHORTCUTS.every(item => groups.has(item.group))).toBe(true)
    for (const group of groups) {
      expect(TASK_SHORTCUTS.some(item => item.group === group)).toBe(true)
    }
  })

  it('发起采集、渲染、发布与审批模板标为需确认（L2）', () => {
    const tierOf = (key: string) => TASK_SHORTCUTS.find(item => item.key === key)?.tier
    for (const key of [
      'collect-news',
      'collect-social',
      'render-video',
      'publish-video',
      'decide-candidates',
    ]) {
      expect(tierOf(key)).toBe(AssistantToolTier.L2)
    }
  })

  it('模板中的【】成对出现', () => {
    for (const item of TASK_SHORTCUTS) {
      expect(item.template.split('【').length).toBe(item.template.split('】').length)
    }
  })
})

describe('featuredShortcuts', () => {
  it('按配置顺序返回欢迎页常用模板，最多 4 条且都存在', () => {
    const featured = featuredShortcuts()
    expect(featured.map(item => item.key)).toEqual(FEATURED_SHORTCUT_KEYS)
    expect(featured.length).toBeLessThanOrEqual(4)
  })
})
