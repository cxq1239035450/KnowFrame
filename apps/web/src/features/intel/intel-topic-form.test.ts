/**
 * @file 行业采集配置表单转换与校验测试
 * @description 覆盖配置与表单之间的转换（语言“不限”、补充维度、定时设置）、新增与修改请求体构造（名称、关键词 / Hashtag 至少一个、Hashtag 规范化与无效提示、版位顺序与至少一个、补充维度与检索策略的顺序与可以为空、定时设置的规范化与完整性校验），以及手动采集表单的预填参数。
 */
import {
  ALL_SOCIAL_PLACEMENTS,
  ALL_SOCIAL_SEARCH_STRATEGIES,
  ALL_VIDEO_ANALYSIS_ASPECTS,
  type IntelTopic,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildCreateIntelTopicRequest,
  buildUpdateIntelTopicRequest,
  EMPTY_INTEL_TOPIC_FORM,
  toIntelTopicFormValues,
  toTopicSearchPrefill,
} from './intel-topic-form'

const TOPIC: IntelTopic = {
  id: '6f1c1d36-9f43-4a8e-9a53-0b1d5c7a1e01',
  name: '护肤',
  keywords: ['护肤'],
  hashtags: ['#skincare'],
  placements: ['tiktok-feed', 'youtube-shorts'],
  market: 'us',
  language: null,
  enabled: false,
  analysisAspects: ['virality'],
  searchStrategies: ['rotate-angles'],
  scheduleFrequency: 'weekly',
  scheduleTimes: ['08:00', '20:00'],
  scheduleWeekdays: [1, 5],
  collectNews: false,
  collectSocial: true,
  nextScheduledAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('表单转换', () => {
  it('新增表单默认全部版位、全球通用、语言不限、启用、全部补充维度、每天 08:00 采集全部内容', () => {
    expect(EMPTY_INTEL_TOPIC_FORM).toMatchObject({
      placements: [...ALL_SOCIAL_PLACEMENTS],
      market: 'global',
      language: 'any',
      enabled: true,
      analysisAspects: [...ALL_VIDEO_ANALYSIS_ASPECTS],
      searchStrategies: [...ALL_SOCIAL_SEARCH_STRATEGIES],
      scheduleFrequency: 'daily',
      scheduleTimes: ['08:00'],
      scheduleWeekdays: [1],
      collectNews: true,
      collectSocial: true,
    })
  })

  it('配置转换为表单时 null 语言对应“不限”', () => {
    expect(toIntelTopicFormValues(TOPIC)).toEqual({
      name: '护肤',
      keywords: ['护肤'],
      hashtags: ['#skincare'],
      placements: ['tiktok-feed', 'youtube-shorts'],
      market: 'us',
      language: 'any',
      enabled: false,
      analysisAspects: ['virality'],
      searchStrategies: ['rotate-angles'],
      scheduleFrequency: 'weekly',
      scheduleTimes: ['08:00', '20:00'],
      scheduleWeekdays: [1, 5],
      collectNews: false,
      collectSocial: true,
    })
  })

  it('预填手动采集表单的检索参数', () => {
    expect(toTopicSearchPrefill({ ...TOPIC, language: 'en' })).toEqual({
      keywords: ['护肤'],
      hashtags: ['#skincare'],
      placements: ['tiktok-feed', 'youtube-shorts'],
      market: 'us',
      language: 'en',
      analysisAspects: ['virality'],
      searchStrategies: ['rotate-angles'],
    })
  })
})

describe('buildCreateIntelTopicRequest', () => {
  it('规范化名称、关键词、Hashtag，版位按枚举顺序排列', () => {
    expect(
      buildCreateIntelTopicRequest({
        ...EMPTY_INTEL_TOPIC_FORM,
        name: ' 护肤 ',
        keywords: [' 护肤 ', '护肤'],
        hashtags: ['SkinCare', '#skincare'],
        placements: ['tiktok-feed', 'youtube-shorts'],
        language: 'en',
        analysisAspects: ['virality', 'audiovisual'],
      }),
    ).toEqual({
      ok: true,
      value: {
        name: '护肤',
        keywords: ['护肤'],
        hashtags: ['#SkinCare'],
        placements: ['youtube-shorts', 'tiktok-feed'],
        market: 'global',
        language: 'en',
        enabled: true,
        analysisAspects: ['audiovisual', 'virality'],
        searchStrategies: [...ALL_SOCIAL_SEARCH_STRATEGIES],
        scheduleFrequency: 'daily',
        scheduleTimes: ['08:00'],
        scheduleWeekdays: [1],
        collectNews: true,
        collectSocial: true,
      },
    })
  })

  it('补充维度可以一个都不选', () => {
    const result = buildCreateIntelTopicRequest({
      ...EMPTY_INTEL_TOPIC_FORM,
      name: 'a',
      keywords: ['a'],
      analysisAspects: [],
    })
    expect(result.ok && result.value.analysisAspects).toEqual([])
  })

  it('检索策略默认全部，按固定顺序提交，可以一个都不选', () => {
    const base = { ...EMPTY_INTEL_TOPIC_FORM, name: 'a', keywords: ['a'] }
    const all = buildCreateIntelTopicRequest(base)
    expect(all.ok && all.value.searchStrategies).toEqual([...ALL_SOCIAL_SEARCH_STRATEGIES])
    const picked = buildCreateIntelTopicRequest({
      ...base,
      searchStrategies: ['profile-terms', 'exclude-seen'],
    })
    expect(picked.ok && picked.value.searchStrategies).toEqual(['exclude-seen', 'profile-terms'])
    const none = buildCreateIntelTopicRequest({ ...base, searchStrategies: [] })
    expect(none.ok && none.value.searchStrategies).toEqual([])
  })
  it('“不限”语言提交为 null', () => {
    const result = buildCreateIntelTopicRequest({
      ...EMPTY_INTEL_TOPIC_FORM,
      name: 'a',
      hashtags: ['#a'],
    })
    expect(result.ok && result.value.language).toBeNull()
  })

  it('校验名称、关键词或 Hashtag、无效 Hashtag 与版位', () => {
    expect(buildCreateIntelTopicRequest({ ...EMPTY_INTEL_TOPIC_FORM, keywords: ['a'] })).toEqual({
      ok: false,
      error: '请填写名称',
    })
    expect(buildCreateIntelTopicRequest({ ...EMPTY_INTEL_TOPIC_FORM, name: 'a' })).toEqual({
      ok: false,
      error: '至少填写一个关键词或 Hashtag',
    })
    expect(
      buildCreateIntelTopicRequest({ ...EMPTY_INTEL_TOPIC_FORM, name: 'a', hashtags: ['a b'] }),
    ).toEqual({ ok: false, error: '无效的 Hashtag：a b' })
    expect(
      buildCreateIntelTopicRequest({
        ...EMPTY_INTEL_TOPIC_FORM,
        name: 'a',
        keywords: ['a'],
        placements: [],
      }),
    ).toEqual({ ok: false, error: '请至少选择一个版位' })
  })
})

describe('定时设置', () => {
  const base = { ...EMPTY_INTEL_TOPIC_FORM, name: 'a', keywords: ['a'] }

  it('执行时间去重并按先后排列，星期升序', () => {
    const result = buildCreateIntelTopicRequest({
      ...base,
      scheduleFrequency: 'weekly',
      scheduleTimes: ['20:00', '08:00', '20:00'],
      scheduleWeekdays: [5, 1, 5],
    })
    expect(result.ok && result.value).toMatchObject({
      scheduleTimes: ['08:00', '20:00'],
      scheduleWeekdays: [1, 5],
    })
  })

  it('定时时要求执行时间、每周的执行日与至少一种采集内容', () => {
    expect(buildCreateIntelTopicRequest({ ...base, scheduleTimes: [] })).toEqual({
      ok: false,
      error: '请至少设置一个执行时间',
    })
    expect(
      buildCreateIntelTopicRequest({ ...base, scheduleFrequency: 'weekly', scheduleWeekdays: [] }),
    ).toEqual({ ok: false, error: '每周执行时请至少选择一天' })
    expect(
      buildCreateIntelTopicRequest({ ...base, collectNews: false, collectSocial: false }),
    ).toEqual({ ok: false, error: '定时采集请至少选择一种采集内容' })
  })

  it('仅手动时不检查定时设置，并保留已填的值', () => {
    const result = buildUpdateIntelTopicRequest({
      ...base,
      scheduleFrequency: 'manual',
      scheduleTimes: [],
      collectNews: false,
      collectSocial: false,
    })
    expect(result.ok && result.value).toMatchObject({
      scheduleFrequency: 'manual',
      scheduleTimes: [],
      collectNews: false,
      collectSocial: false,
    })
  })

  it('执行时间超过上限时提示', () => {
    const result = buildCreateIntelTopicRequest({
      ...base,
      scheduleTimes: ['06:00', '08:00', '12:00', '20:00'],
    })
    expect(result).toEqual({ ok: false, error: '执行时间最多 3 个' })
  })
})

describe('buildUpdateIntelTopicRequest', () => {
  it('提交全部字段，含启用状态', () => {
    expect(buildUpdateIntelTopicRequest(toIntelTopicFormValues(TOPIC))).toEqual({
      ok: true,
      value: {
        name: '护肤',
        keywords: ['护肤'],
        hashtags: ['#skincare'],
        placements: ['youtube-shorts', 'tiktok-feed'],
        market: 'us',
        language: null,
        enabled: false,
        analysisAspects: ['virality'],
        searchStrategies: ['rotate-angles'],
        scheduleFrequency: 'weekly',
        scheduleTimes: ['08:00', '20:00'],
        scheduleWeekdays: [1, 5],
        collectNews: false,
        collectSocial: true,
      },
    })
  })

  it('修改时同样要求至少一个关键词或 Hashtag', () => {
    expect(
      buildUpdateIntelTopicRequest({ ...toIntelTopicFormValues(TOPIC), keywords: [], hashtags: [] })
        .ok,
    ).toBe(false)
  })
})
