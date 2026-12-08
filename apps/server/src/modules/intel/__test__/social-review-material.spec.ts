/**
 * @file 爆款内容校验材料测试
 * @description 验证材料列出行业采集配置、关键词、Hashtag、市场、语言、版位、没有采集到内容的版位、引擎与内容数，每条内容带序号、版位、链接、数据依据、账号、时长、开场钩子、内容标签、互动数据（拿不到时写“未提供”）与评论样本，且输出确定。
 */
import {
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialVideoSource,
} from '@knowframe/shared'
import { buildSocialReviewMaterial } from '../review/social-review-material'

describe('buildSocialReviewMaterial', () => {
  const collection = {
    keywords: ['户外电源'],
    hashtags: ['#camping'],
    placements: [SocialPlacement.TIKTOK_FEED, SocialPlacement.YOUTUBE_SHORTS],
    market: PublishMarket.US,
    language: OutputLanguage.EN,
    engine: 'agy',
  }
  const videos = [
    {
      placement: SocialPlacement.TIKTOK_FEED,
      url: 'https://www.tiktok.com/@acme/video/1',
      accountName: 'acme',
      accountUrl: null,
      title: '开箱',
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      durationSec: 20,
      hookSummary: '停电瞬间',
      hashtags: ['#camping'],
      contentTags: ['开箱', '露营'],
      views: 1000,
      likes: null,
      comments: 5,
      shares: null,
      sampleComments: ['好看'],
      popularityReason: '展示效果',
      dataSource: SocialVideoSource.PAGE,
    },
  ]

  it('列出批次概况与每条内容，缺失的互动数据写未提供', () => {
    const material = buildSocialReviewMaterial(collection, videos, '户外储能')
    for (const text of [
      '行业采集配置：户外储能',
      '关键词：户外电源',
      'Hashtag：#camping',
      '目标市场：美国',
      '内容语言：English',
      '版位：TikTok 信息流、YouTube Shorts',
      '没有采集到内容的版位：YouTube Shorts',
      '采集引擎：agy',
      '内容数：1',
      '## [1] 开箱',
      '- 版位：TikTok 信息流',
      '数据依据：页面核对',
      '时长：20 秒',
      '开场钩子：停电瞬间',
      '内容标签：开箱、露营',
      '互动数据：播放 1000，点赞 未提供，评论 5，分享 未提供',
      '  - 好看',
    ]) {
      expect(material).toContain(text)
    }
    expect(buildSocialReviewMaterial(collection, videos, '户外储能')).toBe(material)
  })

  it('未关联配置时写未关联', () => {
    expect(buildSocialReviewMaterial(collection, [], null)).toContain('行业采集配置：未关联')
  })
})
