/**
 * @file 情报中心地址参数测试
 * @description 覆盖标签页解析（新标签页、旧链接兼容与非法值回落）和画像历史版本分组参数解析。
 */
import { describe, expect, it } from 'vitest'
import { INTEL_TABS, parseIntelTab, parsePersonaHistory } from './useIntelParams'

describe('parseIntelTab', () => {
  it('识别全部标签页', () => {
    INTEL_TABS.forEach(tab => expect(parseIntelTab(tab)).toBe(tab))
    expect(INTEL_TABS).toEqual(['news', 'videos', 'personas', 'collections', 'topics'])
  })

  it('旧链接的标签页对应到新标签页', () => {
    expect(parseIntelTab('items')).toBe('news')
    expect(parseIntelTab('targets')).toBe('topics')
  })

  it('非法值或缺省时回落到热点资讯', () => {
    expect(parseIntelTab(null)).toBe('news')
    expect(parseIntelTab('bogus')).toBe('news')
    expect(parseIntelTab('constructor')).toBe('news')
  })
})

describe('parsePersonaHistory', () => {
  it('版位与市场合法时打开历史版本', () => {
    expect(
      parsePersonaHistory({ topic: 't1', placement: 'tiktok-feed', market: 'us', language: 'en' }),
    ).toEqual({ topicId: 't1', placement: 'tiktok-feed', market: 'us', language: 'en' })
  })

  it('未关联配置与不限语言解析为 null', () => {
    expect(
      parsePersonaHistory({
        topic: null,
        placement: 'youtube-shorts',
        market: 'global',
        language: null,
      }),
    ).toEqual({ topicId: null, placement: 'youtube-shorts', market: 'global', language: null })
    expect(
      parsePersonaHistory({
        topic: '',
        placement: 'youtube-shorts',
        market: 'global',
        language: 'xx',
      })?.language,
    ).toBeNull()
  })

  it('版位或市场不合法时不打开', () => {
    expect(
      parsePersonaHistory({ topic: 't1', placement: 'tiktok', market: 'us', language: null }),
    ).toBeUndefined()
    expect(
      parsePersonaHistory({
        topic: 't1',
        placement: 'tiktok-feed',
        market: 'mars',
        language: null,
      }),
    ).toBeUndefined()
    expect(
      parsePersonaHistory({ topic: 't1', placement: 'tiktok-feed', market: null, language: null }),
    ).toBeUndefined()
  })
})
