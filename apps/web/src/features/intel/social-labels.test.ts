/**
 * @file 爆款内容、用户画像与行业采集配置展示配置测试
 * @description 确认平台、版位、批次类型、触发方式、置信度、画像状态、数据依据与排序方式的展示配置覆盖每个枚举值，下拉选项与枚举一一对应，版位按平台分组，以及市场、语言（含“不限”）和行业配置名称的展示与换算。
 */
import {
  ALL_SOCIAL_PLACEMENTS,
  AudiencePersonaStatus,
  IntelCollectionKind,
  IntelTrigger,
  PersonaConfidence,
  SocialPlatform,
  SocialVideoSort,
  SocialVideoSource,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  ANY_LANGUAGE,
  COLLECTION_KIND_META,
  COLLECTION_KIND_OPTIONS,
  CONFIDENCE_META,
  formatLanguage,
  formatMarket,
  formatTopicName,
  fromLanguageChoice,
  getPlacementMeta,
  getPlacementOptions,
  LANGUAGE_CHOICE_OPTIONS,
  MARKET_OPTIONS,
  PERSONA_STATUS_META,
  PLACEMENT_GROUPS,
  PLACEMENT_OPTIONS,
  PLATFORM_META,
  PLATFORM_OPTIONS,
  toLanguageChoice,
  TRIGGER_META,
  VIDEO_SORT_LABELS,
  VIDEO_SORT_OPTIONS,
  VIDEO_SOURCE_META,
} from './social-labels'

const expectLabelled = (values: readonly string[], meta: Record<string, { label: string }>) =>
  values.forEach(value => expect(meta[value]?.label).toBeTruthy())

describe('展示配置', () => {
  it('每个枚举值都有标签', () => {
    expectLabelled(Object.values(SocialPlatform), PLATFORM_META)
    expectLabelled(Object.values(IntelCollectionKind), COLLECTION_KIND_META)
    expectLabelled(Object.values(IntelTrigger), TRIGGER_META)
    expectLabelled(Object.values(PersonaConfidence), CONFIDENCE_META)
    expectLabelled(Object.values(AudiencePersonaStatus), PERSONA_STATUS_META)
    expectLabelled(Object.values(SocialVideoSource), VIDEO_SOURCE_META)
    Object.values(SocialVideoSort).forEach(sort => expect(VIDEO_SORT_LABELS[sort]).toBeTruthy())
    expect(COLLECTION_KIND_META.social.label).toBe('爆款内容')
  })

  it('版位使用中文名称与所属平台的颜色', () => {
    expect(getPlacementMeta('instagram-post')).toEqual({
      label: 'Instagram 图文帖',
      color: PLATFORM_META.instagram.color,
    })
  })

  it('下拉选项覆盖全部枚举值', () => {
    expect(PLATFORM_OPTIONS.map(option => option.value)).toEqual(Object.values(SocialPlatform))
    expect(PLACEMENT_OPTIONS.map(option => option.value)).toEqual([...ALL_SOCIAL_PLACEMENTS])
    expect(COLLECTION_KIND_OPTIONS.map(option => option.value)).toEqual(
      Object.values(IntelCollectionKind),
    )
    expect(VIDEO_SORT_OPTIONS).toEqual([
      { value: 'recent', label: '最新' },
      { value: 'views', label: '播放量' },
    ])
    expect(MARKET_OPTIONS[0]).toEqual({ value: 'global', label: '全球通用' })
    expect(LANGUAGE_CHOICE_OPTIONS[0]).toEqual({ value: ANY_LANGUAGE, label: '不限' })
  })

  it('版位按平台分组且不重不漏', () => {
    const grouped = PLACEMENT_GROUPS.flatMap(group => group.options.map(option => option.value))
    expect([...grouped].sort()).toEqual([...ALL_SOCIAL_PLACEMENTS].sort())
    expect(PLACEMENT_GROUPS.find(group => group.platform === 'youtube')?.options).toEqual([
      { value: 'youtube-shorts', label: 'YouTube Shorts' },
      { value: 'youtube-video', label: 'YouTube 视频' },
    ])
  })

  it('按平台过滤版位选项，未选平台时为全部', () => {
    expect(getPlacementOptions('tiktok').map(option => option.value)).toEqual(['tiktok-feed'])
    expect(getPlacementOptions(undefined)).toBe(PLACEMENT_OPTIONS)
  })
})

describe('市场、语言与行业配置名称', () => {
  it('市场与语言显示中文名，null 语言显示“不限”', () => {
    expect(formatMarket('us')).toBe('美国')
    expect(formatLanguage('zh-CN')).toBe('简体中文')
    expect(formatLanguage(null)).toBe('不限')
  })

  it('“不限语言”与 null 互相换算', () => {
    expect(toLanguageChoice(null)).toBe(ANY_LANGUAGE)
    expect(toLanguageChoice('en')).toBe('en')
    expect(fromLanguageChoice(ANY_LANGUAGE)).toBeNull()
    expect(fromLanguageChoice(undefined)).toBeNull()
    expect(fromLanguageChoice('ja')).toBe('ja')
  })

  it('未关联行业采集配置显示“通用”', () => {
    expect(formatTopicName(null)).toBe('通用')
    expect(formatTopicName('美妆')).toBe('美妆')
  })
})
