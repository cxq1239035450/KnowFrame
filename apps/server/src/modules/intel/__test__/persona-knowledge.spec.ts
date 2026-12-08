/**
 * @file 用户画像知识库正文测试
 * @description 验证槽位键按配置 id（通用为 general）× 版位 × 市场 × 语言（不限为 any）生成，标题包含行业、版位、市场、语言与版本，正文开头声明为推断而非平台统计数据，并列出各项特征、开场钩子、节奏偏好、置信度、依据与局限（空列表写“无法判断”或“无”）。
 */
import {
  OutputLanguage,
  PersonaConfidence,
  PublishMarket,
  SocialPlacement,
} from '@knowframe/shared'
import {
  buildPersonaKnowledgeContent,
  personaSlotKey,
  personaTitle,
} from '../personas/persona-knowledge'

describe('persona knowledge', () => {
  it('槽位键区分配置、版位、市场与语言', () => {
    expect(
      personaSlotKey({
        topicId: 't1',
        placement: SocialPlacement.YOUTUBE_SHORTS,
        market: PublishMarket.US,
        language: OutputLanguage.EN,
      }),
    ).toBe('persona:t1:youtube-shorts:us:en')
    expect(
      personaSlotKey({
        topicId: null,
        placement: SocialPlacement.TIKTOK_FEED,
        market: PublishMarket.GLOBAL,
        language: null,
      }),
    ).toBe('persona:general:tiktok-feed:global:any')
  })

  it('生成标题与带推断声明的正文', () => {
    const slot = {
      topicId: 't1',
      topicName: '户外储能',
      placement: SocialPlacement.YOUTUBE_SHORTS,
      market: PublishMarket.US,
      language: OutputLanguage.EN,
      version: 3,
    }
    expect(personaTitle(slot)).toBe('户外储能 · YouTube Shorts · 美国 · English 用户画像 v3')
    expect(personaTitle({ ...slot, topicName: null, language: null })).toBe(
      '通用 · YouTube Shorts · 美国 用户画像 v3',
    )
    const content = buildPersonaKnowledgeContent({
      ...slot,
      videoCount: 4,
      profile: {
        summary: '概述',
        ageRange: '18–34 岁',
        genderSkew: '无法判断',
        regions: [],
        languages: ['英语'],
        interests: ['露营'],
        painPoints: [],
        contentPreferences: ['短视频'],
        hookPatterns: ['停电场景开场'],
        pacingPreferences: [],
        tone: '轻松',
        confidence: PersonaConfidence.MEDIUM,
        evidence: [{ url: 'https://www.youtube.com/shorts/1', note: '评论问价格' }],
        caveats: [],
      },
    })
    expect(
      content.startsWith('> 说明：本画像由 Agent 根据「户外储能」行业在 YouTube Shorts 版位'),
    ).toBe(true)
    for (const text of [
      '4 条公开爆款内容',
      '不是平台统计数据',
      '# 户外储能 · YouTube Shorts · 美国 · English 用户画像 v3',
      '- 地区：无法判断',
      '- 语言：英语',
      '## 开场钩子\n\n- 停电场景开场',
      '## 节奏与形式偏好\n\n- 无法判断',
      '中（medium）',
      '- 评论问价格：https://www.youtube.com/shorts/1',
      '## 局限\n\n- 无',
    ]) {
      expect(content).toContain(text)
    }
  })
})
