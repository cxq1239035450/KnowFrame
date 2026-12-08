/**
 * @file 用户画像状态判断、分组与请求构造测试
 * @description 覆盖推断中判断与轮询条件、入库审批链接、列表字段展示，画像分组的键、历史版本查询参数与精确匹配，以及生成画像请求构造。
 */
import { describe, expect, it } from 'vitest'
import {
  buildApprovalLink,
  buildPersonaRequest,
  hasGeneratingPersona,
  isPersonaGenerating,
  joinOrDash,
  matchesPersonaGroup,
  type PersonaGroup,
  personaGroupKey,
  toPersonaGroup,
  toPersonaHistoryQuery,
} from './audience-persona'

const TOPIC_ID = '6f1c1d36-9f43-4a8e-9a53-0b1d5c7a1e01'
const GROUP: PersonaGroup = {
  topicId: TOPIC_ID,
  placement: 'tiktok-feed',
  market: 'us',
  language: 'en',
}
const GENERAL: PersonaGroup = {
  topicId: null,
  placement: 'tiktok-feed',
  market: 'global',
  language: null,
}

describe('轮询判断', () => {
  it('只有推断中的画像需要轮询', () => {
    expect(isPersonaGenerating({ status: 'generating' })).toBe(true)
    expect(isPersonaGenerating({ status: 'completed' })).toBe(false)
    expect(isPersonaGenerating({ status: 'failed' })).toBe(false)
  })

  it('列表中任一画像推断中即轮询，空列表或未加载时不轮询', () => {
    expect(hasGeneratingPersona([{ status: 'completed' }, { status: 'generating' }])).toBe(true)
    expect(hasGeneratingPersona([{ status: 'completed' }, { status: 'failed' }])).toBe(false)
    expect(hasGeneratingPersona([])).toBe(false)
    expect(hasGeneratingPersona(undefined)).toBe(false)
  })
})

describe('展示工具', () => {
  it('入库审批链接显示全部状态并打开候选', () => {
    expect(buildApprovalLink('abc')).toBe('/knowledge-approvals?status=all&candidate=abc')
  })

  it('空列表显示占位符', () => {
    expect(joinOrDash(['中文', '英文'])).toBe('中文、英文')
    expect(joinOrDash([])).toBe('—')
  })
})

describe('画像分组', () => {
  it('提取分组字段并生成稳定的键', () => {
    expect(toPersonaGroup({ ...GROUP, id: 'x', version: 2 } as PersonaGroup)).toEqual(GROUP)
    expect(personaGroupKey(GROUP)).toBe(`${TOPIC_ID}-tiktok-feed-us-en`)
    expect(personaGroupKey(GENERAL)).toBe('general-tiktok-feed-global-any')
  })

  it('历史版本查询：未关联配置与不限语言时不发送对应参数', () => {
    expect(toPersonaHistoryQuery(GROUP)).toEqual({
      topicId: TOPIC_ID,
      placement: 'tiktok-feed',
      market: 'us',
      language: 'en',
      latest: false,
      page: 1,
      pageSize: 100,
    })
    expect(toPersonaHistoryQuery(GENERAL)).toEqual({
      placement: 'tiktok-feed',
      market: 'global',
      latest: false,
      page: 1,
      pageSize: 100,
    })
  })

  it('精确匹配分组，null 只匹配 null', () => {
    expect(matchesPersonaGroup(GROUP, GROUP)).toBe(true)
    expect(matchesPersonaGroup({ ...GENERAL, topicId: TOPIC_ID }, GENERAL)).toBe(false)
    expect(matchesPersonaGroup({ ...GENERAL, language: 'en' }, GENERAL)).toBe(false)
    expect(matchesPersonaGroup(GENERAL, GENERAL)).toBe(true)
  })
})

describe('buildPersonaRequest', () => {
  it('未选配置时为通用画像，“不限”语言为 null', () => {
    expect(
      buildPersonaRequest({ placement: 'youtube-shorts', market: 'global', language: 'any' }),
    ).toEqual({
      ok: true,
      value: { topicId: null, placement: 'youtube-shorts', market: 'global', language: null },
    })
    expect(
      buildPersonaRequest({
        topicId: TOPIC_ID,
        placement: 'tiktok-feed',
        market: 'us',
        language: 'en',
      }),
    ).toEqual({ ok: true, value: GROUP })
  })

  it('必须选择版位', () => {
    expect(buildPersonaRequest({ market: 'global', language: 'any' })).toEqual({
      ok: false,
      error: '请选择版位',
    })
  })
})
