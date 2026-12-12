/**
 * @file 工作室标签页解析测试
 * @description 保证历史评分链接仍能进入成片管理，其他标签和缺省入口可正常打开。
 */
import { describe, expect, it } from 'vitest'
import { parseStudioTab } from './useStudioParams'

describe('工作室标签页', () => {
  it.each(['rate', 'summary'])('旧链接 %s 转入成片列表', tab => {
    expect(parseStudioTab(tab)).toBe('videos')
  })

  it('保留发布页和脚本默认入口', () => {
    expect(parseStudioTab('publish')).toBe('publish')
    expect(parseStudioTab(null)).toBe('generate')
    expect(parseStudioTab('unknown')).toBe('generate')
  })
})
