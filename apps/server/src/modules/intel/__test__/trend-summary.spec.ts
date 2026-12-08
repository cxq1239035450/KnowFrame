/**
 * @file 爆款规律总结纯函数测试
 * @description 验证高频内容标签统计（同一内容重复只计一次、按次数与首次出现排序）、总结提示词包含采集范围与内容并禁止编造互动数据、JSON Schema 限定依据链接与版位，结果规范化（Hashtag 规范化去重、版位说明只保留批次版位、依据只保留提供的链接、缺少必填项时报错），以及知识库标题与正文。
 */
import {
  OutputLanguage,
  PersonaConfidence,
  PublishMarket,
  SocialPlacement,
  type SocialTrendSummary,
  SocialTrendSummarySchema,
} from '@knowframe/shared'
import { buildTrendKnowledgeContent, trendTitle } from '../summaries/trend-knowledge'
import { normalizeTrendSummary, TrendSummaryError } from '../summaries/trend-summary-normalize'
import {
  buildTrendSummaryPrompt,
  countTopContentTags,
  type TrendPromptVideo,
  trendSummaryJsonSchema,
} from '../summaries/trend-summary-prompt'
import { videoRow } from './intel.fixtures'

const URL_A = 'https://www.youtube.com/shorts/aaa'
const URL_B = 'https://www.youtube.com/shorts/bbb'
const PLACEMENTS = [SocialPlacement.YOUTUBE_SHORTS]

const video = (index: number, url: string): TrendPromptVideo =>
  videoRow('t1', index, { placement: SocialPlacement.YOUTUBE_SHORTS, url }) as TrendPromptVideo

const raw = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  summary: '  开头展示漏水画面的内容表现最好 ',
  topicDirections: ['漏水对比', '漏水对比', ''],
  hookPatterns: ['开头 2 秒展示漏水'],
  copywritingTips: ['标题写出痛点'],
  hashtagSuggestions: ['valve', '#Valve', '＃plumbing', 'ball valve'],
  postingTimeObservations: [],
  placementNotes: [
    { placement: SocialPlacement.YOUTUBE_SHORTS, note: '竖屏近景' },
    { placement: SocialPlacement.TIKTOK_FEED, note: '不在批次中' },
  ],
  evidence: [
    { url: `${URL_A}?feature=share`, note: '漏水开场' },
    { url: 'https://evil.example.com/x', note: '编造' },
  ],
  caveats: ['样本少'],
  confidence: 'unknown',
  ...overrides,
})

describe('countTopContentTags', () => {
  it('同一内容重复的标签只计一次，按次数倒序，次数相同按首次出现顺序', () => {
    expect(
      countTopContentTags([
        { contentTags: ['b', 'a', 'a'] },
        { contentTags: ['a', ' c '] },
        { contentTags: ['c'] },
      ]),
    ).toEqual([
      { tag: 'a', count: 2 },
      { tag: 'c', count: 2 },
      { tag: 'b', count: 1 },
    ])
    expect(countTopContentTags([{ contentTags: ['a', 'b', 'c'] }], 2)).toHaveLength(2)
  })
})

describe('buildTrendSummaryPrompt / trendSummaryJsonSchema', () => {
  it('提示词包含行业、版位、市场与内容，并要求不能编造互动数据', () => {
    const prompt = buildTrendSummaryPrompt({
      topic: { name: '阀门', keywords: ['ball valve'], hashtags: ['#valve'] },
      placements: PLACEMENTS,
      market: PublishMarket.US,
      language: OutputLanguage.EN,
      videos: [video(1, URL_A)],
    })
    expect(prompt).toContain('「阀门」行业')
    expect(prompt).toContain('关键词：ball valve')
    expect(prompt).toContain(URL_A)
    expect(prompt).toContain('互动数据为“未提供”时，不能声称')
    expect(prompt).toContain('内容数：1（其中 1 条有播放或点赞数据）')
  })

  it('JSON Schema 依据链接限定为提供的链接，版位限定为批次版位，必填列全', () => {
    const schema = trendSummaryJsonSchema([URL_A], PLACEMENTS) as {
      properties: Record<string, { items?: { properties?: Record<string, { enum?: string[] }> } }>
      required: string[]
    }
    expect(schema.properties.evidence?.items?.properties?.url?.enum).toEqual([URL_A])
    expect(schema.properties.placementNotes?.items?.properties?.placement?.enum).toEqual(PLACEMENTS)
    expect(schema.required).toEqual(Object.keys(schema.properties))
    expect(schema.required).not.toContain('topContentTags')
  })
})

describe('normalizeTrendSummary', () => {
  const scope = {
    allowedUrls: [URL_A, URL_B],
    placements: PLACEMENTS,
    topContentTags: [{ tag: '对比', count: 2 }],
  }

  it('规整文字、Hashtag、版位说明与依据，无效置信度按 low 处理', () => {
    const summary = normalizeTrendSummary(raw(), scope)
    expect(SocialTrendSummarySchema.safeParse(summary).success).toBe(true)
    expect(summary).toMatchObject({
      summary: '开头展示漏水画面的内容表现最好',
      topicDirections: ['漏水对比'],
      hashtagSuggestions: ['#valve', '#plumbing'],
      placementNotes: [{ placement: SocialPlacement.YOUTUBE_SHORTS, note: '竖屏近景' }],
      evidence: [{ url: URL_A, note: '漏水开场' }],
      topContentTags: scope.topContentTags,
      confidence: PersonaConfidence.LOW,
    })
  })

  it('缺少概述、钩子规律或有效依据时抛出 TrendSummaryError', () => {
    expect(() => normalizeTrendSummary(raw({ summary: ' ' }), scope)).toThrow(TrendSummaryError)
    expect(() => normalizeTrendSummary(raw({ hookPatterns: [] }), scope)).toThrow(TrendSummaryError)
    expect(() =>
      normalizeTrendSummary(raw({ evidence: [{ url: 'https://x.com/1', note: 'n' }] }), scope),
    ).toThrow(TrendSummaryError)
    expect(() => normalizeTrendSummary('oops', scope)).toThrow(TrendSummaryError)
  })
})

describe('trend knowledge', () => {
  const summary: SocialTrendSummary = normalizeTrendSummary(raw(), {
    allowedUrls: [URL_A],
    placements: PLACEMENTS,
    topContentTags: [{ tag: '对比', count: 2 }],
  })
  const input = {
    topicName: '阀门',
    placements: PLACEMENTS,
    market: PublishMarket.US,
    language: OutputLanguage.EN,
    collectedAt: new Date('2026-03-04T05:00:00.000Z'),
    videoCount: 7,
    summary,
  }

  it('标题包含行业、版位、市场、语言与采集日期，通用总结标为通用', () => {
    expect(trendTitle(input)).toMatch(/^阀门 · YouTube Shorts · .+ 爆款规律 2026-03-04$/)
    expect(trendTitle({ ...input, topicName: null, language: null })).toMatch(/^通用 · /)
  })

  it('正文注明不是统计数据并列出各部分', () => {
    const content = buildTrendKnowledgeContent(input)
    expect(content).toContain('7 条公开爆款内容归纳，不是平台统计数据')
    expect(content).toContain('#valve #plumbing')
    expect(content).toContain('- 对比（2）')
    expect(content).toContain(`- 漏水开场：${URL_A}`)
  })
})
