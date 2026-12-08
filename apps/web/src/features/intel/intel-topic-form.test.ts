/**
 * @file 行业采集配置表单转换与校验测试
 * @description 覆盖配置与表单之间的转换（语言“不限”）、新增与修改请求体构造（名称、关键词 / Hashtag 至少一个、Hashtag 规范化与无效提示、版位顺序与至少一个），以及手动采集表单的预填参数。
 */
import { ALL_SOCIAL_PLACEMENTS, type IntelTopic } from '@knowframe/shared'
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
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('表单转换', () => {
  it('新增表单默认全部版位、全球通用、语言不限、启用', () => {
    expect(EMPTY_INTEL_TOPIC_FORM).toMatchObject({
      placements: [...ALL_SOCIAL_PLACEMENTS],
      market: 'global',
      language: 'any',
      enabled: true,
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
    })
  })

  it('预填手动采集表单的检索参数', () => {
    expect(toTopicSearchPrefill({ ...TOPIC, language: 'en' })).toEqual({
      keywords: ['护肤'],
      hashtags: ['#skincare'],
      placements: ['tiktok-feed', 'youtube-shorts'],
      market: 'us',
      language: 'en',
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
      },
    })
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
