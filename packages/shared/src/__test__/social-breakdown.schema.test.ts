/**
 * @file 爆款内容拆解请求构造测试
 * @description 覆盖由爆款内容组织按链接分析的请求：标题截断、补充维度、内容 id 与按 schema 截断的平台数据，链接不合规时给出原因。
 */
import { describe, expect, it } from 'vitest'
import {
  buildSocialBreakdownRequest,
  type SocialVideo,
  SocialPlacement,
  SocialPlatform,
  SocialVideoSource,
  VideoAnalysisAspect,
} from '../index'

const VIDEO_ID = '11111111-1111-4111-8111-111111111111'

const socialVideo = (overrides: Partial<SocialVideo> = {}): SocialVideo => ({
  id: VIDEO_ID,
  topicId: null,
  topicName: null,
  platform: SocialPlatform.TIKTOK,
  placement: SocialPlacement.TIKTOK_FEED,
  market: 'us',
  language: 'en',
  url: 'https://www.tiktok.com/@brand/video/1',
  accountName: 'brand',
  accountUrl: null,
  title: '户外电源露营实测',
  description: 'd'.repeat(6000),
  publishedAt: '2026-05-01T00:00:00.000Z',
  durationSec: 30,
  hookSummary: '开头展示停电场景',
  hashtags: ['#camping'],
  contentTags: ['户外'],
  metrics: { views: 100000, likes: 5000, comments: 200, shares: null },
  sampleComments: ['多少钱？'],
  popularityReason: '场景真实',
  dataSource: SocialVideoSource.PAGE,
  firstCollectionId: '22222222-2222-4222-8222-222222222222',
  lastCollectionId: '22222222-2222-4222-8222-222222222222',
  firstSeenAt: '2026-05-02T00:00:00.000Z',
  lastSeenAt: '2026-05-02T00:00:00.000Z',
  ...overrides,
})

describe('buildSocialBreakdownRequest', () => {
  it('带上内容 id、补充维度与截断后的平台数据', () => {
    const built = buildSocialBreakdownRequest(socialVideo({ title: 't'.repeat(300) }), [
      VideoAnalysisAspect.VIRALITY,
    ])
    if (!('request' in built)) throw new Error(built.error)
    expect(built.request).toMatchObject({
      url: 'https://www.tiktok.com/@brand/video/1',
      socialVideoId: VIDEO_ID,
      aspects: [VideoAnalysisAspect.VIRALITY],
      reference: {
        platform: SocialPlatform.TIKTOK,
        placement: SocialPlacement.TIKTOK_FEED,
        views: 100000,
        shares: null,
        popularityReason: '场景真实',
        sampleComments: ['多少钱？'],
      },
    })
    expect(built.request.title).toHaveLength(120)
    expect(built.request.reference?.description).toHaveLength(5000)
  })

  it('没有补充维度时只分析主维度', () => {
    const built = buildSocialBreakdownRequest(socialVideo(), [])
    expect('request' in built && built.request.aspects).toEqual([])
  })

  it('链接不是 http(s) 时返回原因', () => {
    const built = buildSocialBreakdownRequest(socialVideo({ url: 'ftp://example.com/v' }), [])
    expect(built).toHaveProperty('error')
  })
})
