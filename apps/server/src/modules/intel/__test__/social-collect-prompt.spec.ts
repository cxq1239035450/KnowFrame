/**
 * @file 爆款内容采集提示词测试
 * @description 验证提示词列出行业采集配置（名称、关键词、Hashtag、市场、语言）、版位与链接形态、逐版位的搜索示例与搜索次数、打开内容页面优先用 crawler-hub 工具、发布时间放宽要求、Shorts 可用 watch 链接（仅要求 Shorts 时说明）、不轻易返回空列表、按检索策略附上已采集链接 / 搜索角度 / 画像扩充搜索词（未启用时不出现）、条数上限、参考时间、内容标签数量与防编造要求，JSON Schema 把 placement 限定为本次版位、内容标签有数量下限且满足严格结构化输出规则，以及输出确定。
 */
import {
  OutputLanguage,
  PublishMarket,
  SOCIAL_CONTENT_TAGS_MAX,
  SOCIAL_CONTENT_TAGS_MIN,
  SocialPlacement,
} from '@knowframe/shared'
import { CRAWLER_HUB_TOOLS_HINT } from '@integrations/agent/agent-web-tools'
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
      CRAWLER_HUB_TOOLS_HINT,
      'engine 设为 firecrawl',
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

  it('按检索策略附上已采集链接、本批次搜索角度与画像扩充搜索词', () => {
    const prompt = buildSocialCollectPrompt({
      ...input,
      excludedUrls: ['https://www.tiktok.com/@a/video/1', 'https://www.youtube.com/shorts/x'],
      searchAngles: [
        '测评与开箱（review、unboxing、hands on）',
        '原理科普（explained、how it works、guide）',
      ],
      profileTerms: ['控制阀', '油气'],
    })
    for (const text of [
      '## 已采集过的内容',
      '下面 2 条内容此前已经采集过，不要再返回',
      '- https://www.tiktok.com/@a/video/1',
      '- https://www.youtube.com/shorts/x',
      '本批次优先从下面这些角度组织搜索词',
      '测评与开箱（review、unboxing、hands on）；原理科普（explained、how it works、guide）',
      '画像扩充搜索词：控制阀、油气',
      'Hashtag 正文（去掉 #）、画像扩充搜索词分别与该版位的站内限定组合',
    ]) {
      expect(prompt).toContain(text)
    }
    expect(prompt).not.toContain('如加上 review、unboxing')
  })

  it('未启用检索策略时不出现对应内容', () => {
    const prompt = buildSocialCollectPrompt({
      ...input,
      excludedUrls: [],
      searchAngles: [],
      profileTerms: [],
    })
    expect(prompt).not.toContain('已采集过的内容')
    expect(prompt).not.toContain('本批次优先从下面这些角度')
    expect(prompt).not.toContain('画像扩充搜索词')
    expect(prompt).toContain('如加上 review、unboxing')
    expect(prompt).toBe(buildSocialCollectPrompt(input))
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
