/**
 * @file 爆款内容采集提示词测试
 * @description 验证提示词列出行业采集配置（名称、关键词、Hashtag、市场、语言）、版位与链接形态、逐版位的搜索示例与搜索次数、发布时间放宽要求、Shorts 可用 watch 链接（仅要求 Shorts 时说明）、不轻易返回空列表、条数上限、参考时间、内容标签数量与防编造要求，JSON Schema 把 placement 限定为本次版位、内容标签有数量下限且满足严格结构化输出规则，以及输出确定。
 */
import {
  OutputLanguage,
  PublishMarket,
  SOCIAL_CONTENT_TAGS_MAX,
  SOCIAL_CONTENT_TAGS_MIN,
  SocialPlacement,
} from '@knowframe/shared'
import { buildSocialCollectPrompt, socialVideosJsonSchema } from '../social/social-collect-prompt'

const input = {
  topicName: '户外储能',
  keywords: ['户外电源', 'portable power station'],
  hashtags: ['#camping'],
  placements: [SocialPlacement.TIKTOK_FEED, SocialPlacement.YOUTUBE_SHORTS],
  market: PublishMarket.US,
  language: OutputLanguage.EN,
  maxVideos: 12,
  referenceNow: new Date('2026-03-01T00:00:00.000Z'),
}

describe('buildSocialCollectPrompt', () => {
  it('列出行业采集配置、版位、条数上限与防编造要求', () => {
    const prompt = buildSocialCollectPrompt(input)
    for (const text of [
      '行业：户外储能',
      '关键词：户外电源、portable power station',
      'Hashtag：#camping',
      '目标市场：美国',
      '内容语言：English',
      'tiktok-feed：TikTok 信息流（链接形态：',
      '搜索示例：site:tiktok.com 户外电源）',
      '搜索示例：site:youtube.com shorts 户外电源）',
      'YouTube Shorts 在搜索结果中常显示为 youtube.com/watch?v=<id> 链接',
      '只有所有搜索都确实没有相关内容时才返回空列表',
      '至少换 3 组不同的搜索词',
      '不要因为发布时间范围而返回空列表',
      '最多 12 条',
      '2026-03-01T00:00:00.000Z',
      `${SOCIAL_CONTENT_TAGS_MIN}–${SOCIAL_CONTENT_TAGS_MAX} 个简体中文短标签`,
      '填 null，绝不估算',
      '不得编造',
      '搜索结果中直接给出的内容链接',
      'dataSource：成功打开内容页面',
    ]) {
      expect(prompt).toContain(text)
    }
    expect(prompt).not.toContain('instagram-reels')
    expect(buildSocialCollectPrompt(input)).toBe(prompt)
  })

  it('手动关键词采集没有配置名称，语言不限', () => {
    const prompt = buildSocialCollectPrompt({
      ...input,
      topicName: null,
      language: null,
      hashtags: [],
    })
    expect(prompt).toContain('行业：未命名（按关键词与 Hashtag 采集）')
    expect(prompt).toContain('Hashtag：无')
    expect(buildSocialCollectPrompt({ ...input, keywords: [], hashtags: ['#camping'] })).toContain(
      'site:tiktok.com camping）',
    )
    expect(prompt).toContain('内容语言：不限')
  })

  it('未要求 YouTube Shorts 时不说明 watch 链接', () => {
    const prompt = buildSocialCollectPrompt({ ...input, placements: [SocialPlacement.TIKTOK_FEED] })
    expect(prompt).not.toContain('YouTube Shorts 在搜索结果中')
  })
})

describe('socialVideosJsonSchema', () => {
  it('placement 限定为本次版位，所有字段必填且不允许额外字段', () => {
    const schema = socialVideosJsonSchema(input.placements, 12) as {
      properties: { videos: { maxItems: number; items: Record<string, unknown> } }
    }
    const item = schema.properties.videos.items as {
      additionalProperties: boolean
      properties: Record<string, { enum?: string[]; minItems?: number; maxItems?: number }>
      required: string[]
    }
    expect(schema.properties.videos.maxItems).toBe(12)
    expect(item.additionalProperties).toBe(false)
    expect(item.properties.placement!.enum).toEqual(['tiktok-feed', 'youtube-shorts'])
    expect(item.properties.contentTags!.minItems).toBe(SOCIAL_CONTENT_TAGS_MIN)
    expect(item.properties.contentTags!.maxItems).toBe(SOCIAL_CONTENT_TAGS_MAX)
    expect(item.properties.dataSource!.enum).toEqual(['page', 'search'])
    expect(item.required.sort()).toEqual(Object.keys(item.properties).sort())
  })
})
