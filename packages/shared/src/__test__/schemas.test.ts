/**
 * @file 共享 schema 测试
 * @description 验证各 schema 对合法与非法样例的校验结果，以及发布平台画像回退与投放位置到爆款版位的映射，保证前后端契约稳定。
 */
import { describe, expect, it } from 'vitest'
import {
  CreateIntelCollectionRequestSchema,
  findAudience,
  IntelListQuerySchema,
  hasMarketAudience,
  KnowledgeSearchRequestSchema,
  PaginationQuerySchema,
  ProvenanceSchema,
  PUBLISH_AUDIENCES,
  PUBLISH_MARKETS,
  PUBLISH_TO_SOCIAL_PLACEMENTS,
  PublishMarket,
  PublishPlacement,
  QcIssueSchema,
  socialPlacementsForPublish,
} from '../index'

describe('IntelListQuerySchema', () => {
  it('关键词去掉首尾空白，空白或超长关键词被拒绝', () => {
    expect(IntelListQuerySchema.parse({ keyword: ' 阀门 ' }).keyword).toBe('阀门')
    expect(IntelListQuerySchema.parse({}).keyword).toBeUndefined()
    expect(IntelListQuerySchema.safeParse({ keyword: '   ' }).success).toBe(false)
    expect(IntelListQuerySchema.safeParse({ keyword: 'a'.repeat(101) }).success).toBe(false)
  })
})

describe('PaginationQuerySchema', () => {
  it('把 query 字符串转换为数字并填充默认值', () => {
    expect(PaginationQuerySchema.parse({ page: '2' })).toEqual({ page: 2, pageSize: 20 })
  })

  it('拒绝超出上限的 pageSize', () => {
    expect(PaginationQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false)
  })
})

describe('ProvenanceSchema', () => {
  const valid = {
    sourceType: 'industry',
    sourceUrl: 'https://example.com/a',
    sourceName: '示例站点',
    fetchedAt: '2026-01-01T00:00:00Z',
    publishedAt: null,
  }

  it('允许发布时间为空，市场、语言与行业采集配置有默认值', () => {
    expect(ProvenanceSchema.parse(valid)).toEqual({
      ...valid,
      market: 'global',
      language: null,
      topicId: null,
    })
  })

  it('拒绝未知的市场与语言', () => {
    expect(ProvenanceSchema.safeParse({ ...valid, market: 'mars' }).success).toBe(false)
    expect(ProvenanceSchema.safeParse({ ...valid, language: 'xx' }).success).toBe(false)
  })

  it('拒绝缺少来源地址的资料', () => {
    expect(ProvenanceSchema.safeParse({ ...valid, sourceUrl: 'not-a-url' }).success).toBe(false)
  })

  it('拒绝未知的来源类型', () => {
    expect(ProvenanceSchema.safeParse({ ...valid, sourceType: 'rumor' }).success).toBe(false)
  })
})

describe('KnowledgeSearchRequestSchema', () => {
  it('拒绝只有空白的查询', () => {
    expect(KnowledgeSearchRequestSchema.safeParse({ query: '   ' }).success).toBe(false)
  })
})

describe('QcIssueSchema', () => {
  it('要求时间码为 HH:MM:SS 格式', () => {
    const base = { type: 'subtitle', description: '字幕错字' }
    expect(QcIssueSchema.safeParse({ ...base, timecode: '00:00:05' }).success).toBe(true)
    expect(QcIssueSchema.safeParse({ ...base, timecode: '5s' }).success).toBe(false)
  })
})

describe('KnowledgeSearchRequestSchema.kinds', () => {
  it('可选地限定条目类型，拒绝空列表与未知类型', () => {
    expect(KnowledgeSearchRequestSchema.parse({ query: 'a' }).kinds).toBeUndefined()
    expect(KnowledgeSearchRequestSchema.parse({ query: 'a', kinds: ['persona'] }).kinds).toEqual([
      'persona',
    ])
    expect(KnowledgeSearchRequestSchema.safeParse({ query: 'a', kinds: [] }).success).toBe(false)
    expect(KnowledgeSearchRequestSchema.safeParse({ query: 'a', kinds: ['x'] }).success).toBe(false)
  })
})

describe('CreateIntelCollectionRequestSchema', () => {
  it('默认不关联行业采集配置、全球市场、不限语言；不再接受来源类型', () => {
    const parsed = CreateIntelCollectionRequestSchema.parse({
      keywords: ['a', 'a'],
      sourceTypes: ['competitor'],
    })
    expect(parsed).toEqual({
      keywords: ['a'],
      topicId: null,
      profileId: null,
      market: 'global',
      language: null,
    })
  })

  it('拒绝空关键词与未知市场', () => {
    expect(CreateIntelCollectionRequestSchema.safeParse({ keywords: [] }).success).toBe(false)
    expect(
      CreateIntelCollectionRequestSchema.safeParse({ keywords: ['a'], market: 'mars' }).success,
    ).toBe(false)
  })
})

describe('发布平台与爆款版位映射', () => {
  it('投放位置按优先级映射到爆款内容版位', () => {
    expect(socialPlacementsForPublish('youtube-shorts')).toEqual(['youtube-shorts'])
    expect(socialPlacementsForPublish('youtube-video')).toEqual(['youtube-video'])
    expect(socialPlacementsForPublish('tiktok-feed')).toEqual(['tiktok-feed'])
    expect(socialPlacementsForPublish('tiktok-stories')).toEqual(['tiktok-feed'])
    expect(socialPlacementsForPublish('instagram-reels')).toEqual([
      'instagram-reels',
      'instagram-post',
    ])
    expect(socialPlacementsForPublish('instagram-stories')).toEqual([
      'instagram-reels',
      'instagram-post',
    ])
    expect(socialPlacementsForPublish('facebook-reels')).toEqual([
      'facebook-reels',
      'facebook-video',
    ])
    expect(socialPlacementsForPublish('facebook-stories')).toEqual([
      'facebook-reels',
      'facebook-video',
    ])
    expect(Object.keys(PUBLISH_TO_SOCIAL_PLACEMENTS).sort()).toEqual(
      Object.values(PublishPlacement).sort(),
    )
  })

  it('没有市场专属画像时回退到全球通用画像', () => {
    expect(findAudience('tiktok', 'jp')).toBe(PUBLISH_AUDIENCES.tiktok.global)
    expect(hasMarketAudience('tiktok', 'jp')).toBe(false)
    expect(findAudience('tiktok', 'us')).toBe(PUBLISH_AUDIENCES.tiktok.us)
    expect(hasMarketAudience('tiktok', 'us')).toBe(true)
    expect(hasMarketAudience('youtube', 'global')).toBe(true)
  })

  it('每个目标市场都有中文名称且不重复', () => {
    expect(PUBLISH_MARKETS.map(market => market.id).sort()).toEqual(
      Object.values(PublishMarket).sort(),
    )
    expect(PUBLISH_MARKETS.every(market => market.label.length > 0)).toBe(true)
  })
})
