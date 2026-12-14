/**
 * @file 成片与发布页标签解析测试
 * @description 缺省或未知的标签进入成片列表，发布与数据可直接打开。
 */
import { describe, expect, it } from 'vitest'
import { parsePublishingTab } from './usePublishingParams'

describe('成片与发布页标签', () => {
  it('保留发布与数据，缺省或未知时进入成片列表', () => {
    expect(parsePublishingTab('publish')).toBe('publish')
    expect(parsePublishingTab('videos')).toBe('videos')
    expect(parsePublishingTab(null)).toBe('videos')
    expect(parsePublishingTab('rate')).toBe('videos')
  })
})
