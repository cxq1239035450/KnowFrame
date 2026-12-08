/**
 * @file 用户画像推断提示词测试
 * @description 验证依据内容按播放量倒序（没有播放量的排后、相同时按最近采集时间）挑选且不修改入参，提示词列出行业采集配置（或通用）、版位、市场、语言、内容（时长、开场钩子、内容标签、Hashtag）与防编造要求，JSON Schema 把依据链接限定为提供的内容链接且满足严格结构化输出规则。
 */
import {
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialVideoSource,
} from '@knowframe/shared'
import {
  audiencePersonaJsonSchema,
  buildAudiencePersonaPrompt,
  type PersonaPromptVideo,
  selectPersonaVideos,
} from '../personas/audience-persona-prompt'

const at = (day: number): Date => new Date(Date.UTC(2026, 0, day))

const video = (url: string, views: number | null, day: number): PersonaPromptVideo => ({
  url,
  accountName: 'acme',
  title: `标题 ${url}`,
  description: '描述',
  publishedAt: null,
  durationSec: 28,
  hookSummary: '开头展示断电露营场景',
  hashtags: ['#camping'],
  contentTags: ['露营', '开箱'],
  views,
  likes: null,
  comments: null,
  shares: null,
  sampleComments: ['多少钱？'],
  popularityReason: '',
  dataSource: SocialVideoSource.SEARCH,
  lastSeenAt: at(day),
})

describe('selectPersonaVideos', () => {
  it('播放量倒序，没有播放量的排后，相同时按最近采集时间，截取上限', () => {
    const videos = [video('a', null, 5), video('b', 10, 1), video('c', 10, 3), video('d', 99, 1)]
    expect(selectPersonaVideos(videos, 3).map(v => v.url)).toEqual(['d', 'c', 'b'])
    expect(videos.map(v => v.url)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('buildAudiencePersonaPrompt', () => {
  it('列出行业采集配置、版位、市场、语言、内容与推断要求', () => {
    const prompt = buildAudiencePersonaPrompt({
      topic: { name: '户外储能', keywords: ['户外电源'], hashtags: ['#camping'] },
      placement: SocialPlacement.INSTAGRAM_REELS,
      market: PublishMarket.US,
      language: OutputLanguage.EN,
      videos: [video('https://www.instagram.com/reel/1', 5, 1)],
    })
    for (const text of [
      '「户外储能」行业在 Instagram Reels 版位上',
      '行业：户外储能',
      '关键词：户外电源',
      'Hashtag：#camping',
      '目标市场：美国',
      '内容语言：English',
      '[1] 标题 https://www.instagram.com/reel/1',
      '- 时长：28 秒',
      '- 开场钩子：开头展示断电露营场景',
      '- 内容标签：露营、开箱',
      '互动数据：播放 5，点赞 未提供',
      '  - 多少钱？',
      '不是平台统计数据',
      'confidence 必须为 low',
      'hookPatterns',
    ]) {
      expect(prompt).toContain(text)
    }
  })

  it('通用画像不列关键词，语言不限', () => {
    const prompt = buildAudiencePersonaPrompt({
      topic: null,
      placement: SocialPlacement.TIKTOK_FEED,
      market: PublishMarket.GLOBAL,
      language: null,
      videos: [{ ...video('https://www.tiktok.com/@a/video/1', null, 1), durationSec: null }],
    })
    expect(prompt).toContain('已采集行业在 TikTok 信息流 版位上')
    expect(prompt).toContain('行业：通用（不限行业采集配置）')
    expect(prompt).toContain('内容语言：不限')
    expect(prompt).toContain('- 时长：未知或图文')
    expect(prompt).not.toContain('关键词：')
  })
})

describe('audiencePersonaJsonSchema', () => {
  it('依据链接限定为提供的内容链接，所有字段必填', () => {
    const schema = audiencePersonaJsonSchema(['https://a', 'https://b']) as {
      additionalProperties: boolean
      properties: Record<string, unknown> & {
        evidence: { items: { properties: { url: { enum: string[] } } } }
      }
      required: string[]
    }
    expect(schema.additionalProperties).toBe(false)
    expect(schema.properties.evidence.items.properties.url.enum).toEqual(['https://a', 'https://b'])
    expect(schema.properties).toHaveProperty('hookPatterns')
    expect(schema.properties).toHaveProperty('pacingPreferences')
    expect(schema.required.sort()).toEqual(Object.keys(schema.properties).sort())
  })
})
