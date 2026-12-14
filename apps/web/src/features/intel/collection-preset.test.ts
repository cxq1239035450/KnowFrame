/**
 * @file 新建采集预填测试
 * @description 覆盖从行业采集配置“立即采集”与从原批次“重新采集”时生成的表单初始值：配置关联、关键词上限、语言不限的转换与爆款内容的版位等参数。
 */
import { type IntelCollection, INTEL_MAX_KEYWORDS, type IntelTopic } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { presetFromCollection, presetFromTopic } from './collection-preset'

const TOPIC = {
  id: '00000000-0000-4000-8000-000000000001',
  name: '阀门',
  keywords: Array.from({ length: INTEL_MAX_KEYWORDS + 2 }, (_, index) => `k${index}`),
  hashtags: ['#valve'],
  placements: ['tiktok-feed'],
  market: 'us',
  language: null,
  enabled: true,
  analysisAspects: [],
  searchStrategies: [],
} as unknown as IntelTopic

const COLLECTION = {
  id: '00000000-0000-4000-8000-000000000002',
  kind: 'social',
  topicId: null,
  keywords: ['valve'],
  hashtags: ['#valve'],
  placements: ['youtube-shorts'],
  analysisAspects: [],
  searchStrategies: [],
  market: 'global',
  language: 'en',
} as unknown as IntelCollection

describe('presetFromTopic', () => {
  it('两种表单都关联配置并预填参数，默认爆款内容', () => {
    const preset = presetFromTopic(TOPIC)
    expect(preset.kind).toBe('social')
    expect(preset.news).toMatchObject({ topicId: TOPIC.id, market: 'us', language: 'any' })
    expect(preset.news.keywords).toHaveLength(INTEL_MAX_KEYWORDS)
    expect(preset.social).toMatchObject({ topicId: TOPIC.id, placements: ['tiktok-feed'] })
    expect(preset.social.hashtags).toEqual(['#valve'])
  })
})

describe('presetFromCollection', () => {
  it('爆款内容批次带入原类型与全部参数，未关联配置时不写 topicId', () => {
    const preset = presetFromCollection(COLLECTION)
    expect(preset.kind).toBe('social')
    expect(preset.social).toMatchObject({
      keywords: ['valve'],
      hashtags: ['#valve'],
      placements: ['youtube-shorts'],
      language: 'en',
    })
    expect(preset.social).not.toHaveProperty('topicId')
  })

  it('热点资讯批次只预填热点资讯表单', () => {
    const preset = presetFromCollection({
      ...COLLECTION,
      kind: 'news',
      topicId: TOPIC.id,
      language: null,
    })
    expect(preset).toEqual({
      kind: 'news',
      news: { topicId: TOPIC.id, keywords: ['valve'], market: 'global', language: 'any' },
      social: {},
    })
  })
})
