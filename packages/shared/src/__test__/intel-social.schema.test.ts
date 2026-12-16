/**
 * @file 行业采集配置、爆款内容与用户画像 schema 测试
 * @description 验证版位链接识别、Hashtag 规范化、行业采集配置（含检索策略、定时设置与关联数据数量）、爆款内容采集请求、爆款内容与列表查询、用户画像与爆款规律总结对合法与非法样例的校验结果，保证前后端契约稳定。
 */
import { describe, expect, it } from 'vitest'
import {
  ALL_SOCIAL_PLACEMENTS,
  ALL_SOCIAL_SEARCH_STRATEGIES,
  ALL_VIDEO_ANALYSIS_ASPECTS,
  AudiencePersonaListQuerySchema,
  AudiencePersonaProfileSchema,
  CreateAudiencePersonaRequestSchema,
  CreateIntelTopicRequestSchema,
  CreateSocialCollectionRequestSchema,
  detectSocialPlacement,
  INTEL_TOPIC_MAX_HASHTAGS,
  INTEL_TOPIC_MAX_SCHEDULE_TIMES,
  IntelScheduleFrequency,
  IntelTopicListQuerySchema,
  IntelTopicUsageSchema,
  isSocialPlacementUrl,
  isSocialPlatformUrl,
  normalizeHashtag,
  placementsOfPlatform,
  SOCIAL_CONTENT_TAGS_MAX,
  SOCIAL_CONTENT_TAGS_MIN,
  SocialPlacement,
  SocialTrendSummaryAgentSchema,
  SocialTrendSummarySchema,
  SocialVideoListQuerySchema,
  SocialVideoSchema,
  topicScheduleError,
  UpdateIntelTopicRequestSchema,
} from '../index'

const ID = '11111111-1111-4111-8111-111111111111'
const NOW = '2026-01-01T00:00:00Z'

describe('isSocialPlatformUrl', () => {
  it('接受平台域名及其子域名', () => {
    expect(isSocialPlatformUrl('tiktok', 'https://www.tiktok.com/@brand/video/1')).toBe(true)
    expect(isSocialPlatformUrl('youtube', 'https://youtu.be/abc')).toBe(true)
    expect(isSocialPlatformUrl('youtube', 'https://m.youtube.com/watch?v=abc')).toBe(true)
    expect(isSocialPlatformUrl('facebook', 'https://fb.watch/xyz')).toBe(true)
    expect(isSocialPlatformUrl('instagram', 'https://www.instagram.com/reel/abc')).toBe(true)
  })

  it('拒绝其他平台、仿冒域名、非 http(s) 与非法链接', () => {
    expect(isSocialPlatformUrl('tiktok', 'https://www.youtube.com/watch?v=1')).toBe(false)
    expect(isSocialPlatformUrl('youtube', 'https://notyoutube.com/watch?v=1')).toBe(false)
    expect(isSocialPlatformUrl('instagram', 'ftp://instagram.com/x')).toBe(false)
    expect(isSocialPlatformUrl('facebook', 'not a url')).toBe(false)
    expect(isSocialPlatformUrl('youtube', 'https://youtube.com@evil.example/x')).toBe(false)
  })
})

describe('detectSocialPlacement', () => {
  it.each([
    ['https://www.youtube.com/shorts/abc_DEF-1', 'youtube-shorts'],
    ['https://m.youtube.com/shorts/abc?feature=share', 'youtube-shorts'],
    ['https://www.youtube.com/watch?v=abc123', 'youtube-video'],
    ['https://www.youtube.com/watch?list=PL1&v=abc123#t=10', 'youtube-video'],
    ['https://www.youtube.com/live/abc123', 'youtube-video'],
    ['https://youtu.be/abc123?si=x', 'youtube-video'],
    ['https://www.tiktok.com/@brand.official/video/7312345678901234567', 'tiktok-feed'],
    ['https://www.tiktok.com/%40brand/video/7312345678901234567?lang=en', 'tiktok-feed'],
    ['https://www.instagram.com/reel/C1a2B3c4D5e/', 'instagram-reels'],
    ['https://www.instagram.com/reels/C1a2B3c4D5e/', 'instagram-reels'],
    ['https://www.instagram.com/someuser/reel/C1a2B3c4D5e/', 'instagram-reels'],
    ['https://www.instagram.com/p/C1a2B3c4D5e/', 'instagram-post'],
    ['https://www.instagram.com/someuser/p/C1a2B3c4D5e/?img_index=1', 'instagram-post'],
    ['https://www.facebook.com/reel/1234567890', 'facebook-reels'],
    ['https://www.facebook.com/brandpage/videos/1234567890/', 'facebook-video'],
    ['https://www.facebook.com/brandpage/videos/vb.123/456/', 'facebook-video'],
    ['https://www.facebook.com/watch/?v=1234567890', 'facebook-video'],
    ['https://m.facebook.com/watch?v=1234567890', 'facebook-video'],
    ['https://www.facebook.com/videos/1234567890', 'facebook-video'],
    ['https://fb.watch/abcDEF123/', 'facebook-video'],
  ])('%s → %s', (url, placement) => {
    expect(detectSocialPlacement(url)).toBe(placement)
  })

  it.each([
    // 账号主页、搜索页、话题页
    'https://www.youtube.com/@brand',
    'https://www.youtube.com/results?search_query=skincare',
    'https://www.youtube.com/hashtag/skincare',
    'https://www.youtube.com/watch',
    'https://www.tiktok.com/@brand',
    'https://www.tiktok.com/tag/skincare',
    'https://www.tiktok.com/search?q=skincare',
    'https://www.instagram.com/someuser/',
    'https://www.instagram.com/someuser/reels/',
    'https://www.instagram.com/explore/tags/skincare/',
    'https://www.facebook.com/brandpage',
    'https://www.facebook.com/brandpage/videos/',
    'https://www.facebook.com/watch/',
    'https://www.facebook.com/hashtag/skincare',
    // 跨平台、仿冒域名与非法链接
    'https://www.tiktok.com/shorts/abc',
    'https://www.instagram.com/@brand/video/123',
    'https://notyoutube.com/shorts/abc',
    'https://youtube.com@evil.example/shorts/abc',
    'ftp://www.youtube.com/shorts/abc',
    'not a url',
  ])('%s → null', url => {
    expect(detectSocialPlacement(url)).toBeNull()
  })

  it('isSocialPlacementUrl 只在版位一致时为 true', () => {
    expect(isSocialPlacementUrl('youtube-shorts', 'https://www.youtube.com/shorts/abc')).toBe(true)
    expect(isSocialPlacementUrl('youtube-video', 'https://www.youtube.com/shorts/abc')).toBe(false)
    expect(isSocialPlacementUrl('instagram-post', 'https://www.instagram.com/reel/abc')).toBe(false)
    expect(isSocialPlacementUrl('tiktok-feed', 'https://www.tiktok.com/@a')).toBe(false)
  })

  it('placementsOfPlatform 按枚举顺序返回平台下的版位', () => {
    expect(placementsOfPlatform('youtube')).toEqual(['youtube-shorts', 'youtube-video'])
    expect(placementsOfPlatform('tiktok')).toEqual(['tiktok-feed'])
    expect(ALL_SOCIAL_PLACEMENTS).toEqual(Object.values(SocialPlacement))
  })
})

describe('normalizeHashtag', () => {
  it('去掉首尾空白与开头的 #，保留原语言与大小写', () => {
    expect(normalizeHashtag('  SkinCare ')).toBe('#SkinCare')
    expect(normalizeHashtag('##护肤')).toBe('#护肤')
    expect(normalizeHashtag('# glowup')).toBe('#glowup')
    expect(normalizeHashtag('＃美妆')).toBe('#美妆')
  })

  it('拒绝空值、含空白或内部 # 的输入', () => {
    expect(normalizeHashtag('')).toBeNull()
    expect(normalizeHashtag(' # ')).toBeNull()
    expect(normalizeHashtag('skin care')).toBeNull()
    expect(normalizeHashtag('#a#b')).toBeNull()
  })
})

describe('CreateIntelTopicRequestSchema', () => {
  it('补默认值，规范化 Hashtag 并忽略大小写去重', () => {
    const parsed = CreateIntelTopicRequestSchema.parse({
      name: ' 护肤行业 ',
      keywords: ['skincare', 'skincare'],
      hashtags: ['SkinCare', '#skincare', '护肤'],
    })
    expect(parsed).toEqual({
      name: '护肤行业',
      keywords: ['skincare'],
      hashtags: ['#SkinCare', '#护肤'],
      placements: ALL_SOCIAL_PLACEMENTS,
      market: 'global',
      language: null,
      enabled: true,
      analysisAspects: [...ALL_VIDEO_ANALYSIS_ASPECTS],
      searchStrategies: [...ALL_SOCIAL_SEARCH_STRATEGIES],
      scheduleFrequency: 'daily',
      scheduleTimes: ['08:00'],
      scheduleWeekdays: [1],
      collectNews: true,
      collectSocial: true,
    })
  })

  it('执行时间去重并排序，拒绝格式错误与超过上限', () => {
    const base = { name: 'A', keywords: ['a'] }
    expect(
      CreateIntelTopicRequestSchema.parse({ ...base, scheduleTimes: ['14:30', '08:00', '14:30'] })
        .scheduleTimes,
    ).toEqual(['08:00', '14:30'])
    for (const time of ['8:00', '24:00', '12:60', '1200']) {
      expect(
        CreateIntelTopicRequestSchema.safeParse({ ...base, scheduleTimes: [time] }).success,
      ).toBe(false)
    }
    const tooMany = Array.from({ length: INTEL_TOPIC_MAX_SCHEDULE_TIMES + 1 }, (_, i) => `0${i}:00`)
    expect(
      CreateIntelTopicRequestSchema.safeParse({ ...base, scheduleTimes: tooMany }).success,
    ).toBe(false)
  })

  it('定时设置必须完整，仅手动时不检查', () => {
    const base = { name: 'A', keywords: ['a'] }
    const message = (body: object): string | undefined => {
      const result = CreateIntelTopicRequestSchema.safeParse({ ...base, ...body })
      return result.success ? undefined : result.error.issues[0]?.message
    }
    expect(message({ scheduleTimes: [] })).toBe('请至少设置一个执行时间')
    expect(message({ scheduleFrequency: 'weekly', scheduleWeekdays: [] })).toBe(
      '每周执行时请至少选择一天',
    )
    expect(message({ collectNews: false, collectSocial: false })).toBe(
      '定时采集请至少选择一种采集内容',
    )
    expect(
      message({
        scheduleFrequency: 'manual',
        scheduleTimes: [],
        collectNews: false,
        collectSocial: false,
      }),
    ).toBeUndefined()
    expect(
      CreateIntelTopicRequestSchema.parse({
        ...base,
        scheduleFrequency: 'weekly',
        scheduleWeekdays: [5, 1, 5],
      }).scheduleWeekdays,
    ).toEqual([1, 5])
    expect(message({ scheduleWeekdays: [0] })).toBeDefined()
    expect(message({ scheduleWeekdays: [8] })).toBeDefined()
    expect(message({ scheduleFrequency: 'hourly' })).toBeDefined()
  })

  it('自动拆解的补充维度可以为空，拒绝未知维度', () => {
    const base = { name: 'A', keywords: ['a'] }
    expect(
      CreateIntelTopicRequestSchema.parse({ ...base, analysisAspects: [] }).analysisAspects,
    ).toEqual([])
    expect(
      CreateIntelTopicRequestSchema.parse({ ...base, analysisAspects: ['virality', 'pacing'] })
        .analysisAspects,
    ).toEqual(['pacing', 'virality'])
    expect(
      CreateIntelTopicRequestSchema.safeParse({ ...base, analysisAspects: ['music'] }).success,
    ).toBe(false)
  })

  it('检索策略默认全部启用，可以为空，按固定顺序去重，拒绝未知策略', () => {
    const base = { name: 'A', keywords: ['a'] }
    expect(
      CreateIntelTopicRequestSchema.parse({ ...base, searchStrategies: [] }).searchStrategies,
    ).toEqual([])
    expect(
      CreateIntelTopicRequestSchema.parse({
        ...base,
        searchStrategies: ['profile-terms', 'exclude-seen', 'profile-terms'],
      }).searchStrategies,
    ).toEqual(['exclude-seen', 'profile-terms'])
    expect(
      CreateIntelTopicRequestSchema.safeParse({ ...base, searchStrategies: ['random'] }).success,
    ).toBe(false)
    expect(UpdateIntelTopicRequestSchema.parse({ searchStrategies: [] })).toEqual({
      searchStrategies: [],
    })
  })

  it('只填 Hashtag 也合法', () => {
    expect(CreateIntelTopicRequestSchema.safeParse({ name: 'A', hashtags: ['#a'] }).success).toBe(
      true,
    )
  })

  it('拒绝没有关键词也没有 Hashtag、空版位、非法 Hashtag 与超出上限', () => {
    expect(CreateIntelTopicRequestSchema.safeParse({ name: 'A' }).success).toBe(false)
    expect(
      CreateIntelTopicRequestSchema.safeParse({ name: 'A', keywords: ['a'], placements: [] })
        .success,
    ).toBe(false)
    expect(
      CreateIntelTopicRequestSchema.safeParse({ name: 'A', hashtags: ['skin care'] }).success,
    ).toBe(false)
    const many = Array.from({ length: INTEL_TOPIC_MAX_HASHTAGS + 1 }, (_, i) => `#tag${i}`)
    expect(CreateIntelTopicRequestSchema.safeParse({ name: 'A', hashtags: many }).success).toBe(
      false,
    )
    expect(
      CreateIntelTopicRequestSchema.safeParse({ name: 'A', keywords: ['a'], market: 'mars' })
        .success,
    ).toBe(false)
  })
})

describe('UpdateIntelTopicRequestSchema', () => {
  it('只包含传入的字段，拒绝空修改', () => {
    expect(UpdateIntelTopicRequestSchema.parse({ enabled: false })).toEqual({ enabled: false })
    expect(UpdateIntelTopicRequestSchema.parse({ hashtags: ['a'] })).toEqual({ hashtags: ['#a'] })
    expect(UpdateIntelTopicRequestSchema.safeParse({}).success).toBe(false)
  })

  it('可以只修改定时设置，完整性由服务端合并后校验', () => {
    expect(
      UpdateIntelTopicRequestSchema.parse({
        scheduleTimes: ['21:00', '09:30'],
        collectNews: false,
      }),
    ).toEqual({ scheduleTimes: ['09:30', '21:00'], collectNews: false })
  })
})

describe('topicScheduleError', () => {
  const base = {
    scheduleFrequency: IntelScheduleFrequency.DAILY,
    scheduleTimes: ['08:00'],
    scheduleWeekdays: [],
    collectNews: true,
    collectSocial: false,
  }
  it('每天、工作日不需要执行日，每周需要', () => {
    expect(topicScheduleError(base)).toBeNull()
    expect(
      topicScheduleError({ ...base, scheduleFrequency: IntelScheduleFrequency.WEEKDAYS }),
    ).toBeNull()
    expect(topicScheduleError({ ...base, scheduleFrequency: IntelScheduleFrequency.WEEKLY })).toBe(
      '每周执行时请至少选择一天',
    )
  })
})

describe('IntelTopicListQuerySchema', () => {
  it('把 query 字符串转换为布尔值', () => {
    expect(IntelTopicListQuerySchema.parse({ enabled: 'false' }).enabled).toBe(false)
    expect(IntelTopicListQuerySchema.parse({}).enabled).toBeUndefined()
  })
})

describe('IntelTopicUsageSchema', () => {
  it('四类历史数据数量都是非负整数', () => {
    const usage = { collectionCount: 3, newsItemCount: 0, socialVideoCount: 12, personaCount: 1 }
    expect(IntelTopicUsageSchema.parse(usage)).toEqual(usage)
    expect(IntelTopicUsageSchema.safeParse({ ...usage, personaCount: -1 }).success).toBe(false)
    expect(IntelTopicUsageSchema.safeParse({ ...usage, newsItemCount: 1.5 }).success).toBe(false)
  })
})

describe('CreateSocialCollectionRequestSchema', () => {
  it('默认覆盖全部版位、全球市场、不限语言', () => {
    const parsed = CreateSocialCollectionRequestSchema.parse({ keywords: ['skincare'] })
    expect(parsed).toEqual({
      topicId: null,
      profileId: null,
      keywords: ['skincare'],
      hashtags: [],
      placements: ALL_SOCIAL_PLACEMENTS,
      market: 'global',
      language: null,
      analysisAspects: null,
      searchStrategies: null,
    })
  })

  it('补充维度不传时为 null（取配置），传空数组时保留', () => {
    expect(
      CreateSocialCollectionRequestSchema.parse({ keywords: ['a'], analysisAspects: [] })
        .analysisAspects,
    ).toEqual([])
  })

  it('检索策略不传时为 null（取配置），传空数组时保留，拒绝未知策略', () => {
    expect(
      CreateSocialCollectionRequestSchema.parse({ keywords: ['a'], searchStrategies: [] })
        .searchStrategies,
    ).toEqual([])
    expect(
      CreateSocialCollectionRequestSchema.parse({
        keywords: ['a'],
        searchStrategies: ['rotate-angles'],
      }).searchStrategies,
    ).toEqual(['rotate-angles'])
    expect(
      CreateSocialCollectionRequestSchema.safeParse({ keywords: ['a'], searchStrategies: ['x'] })
        .success,
    ).toBe(false)
  })

  it('请求取值原样使用并去重', () => {
    const parsed = CreateSocialCollectionRequestSchema.parse({
      topicId: ID,
      hashtags: ['#a'],
      placements: ['tiktok-feed', 'tiktok-feed'],
      market: 'jp',
      language: 'ja',
    })
    expect(parsed.placements).toEqual(['tiktok-feed'])
    expect(parsed.market).toBe('jp')
    expect(parsed.language).toBe('ja')
  })

  it('拒绝没有关键词也没有 Hashtag、未知版位与非法 id', () => {
    expect(CreateSocialCollectionRequestSchema.safeParse({}).success).toBe(false)
    expect(
      CreateSocialCollectionRequestSchema.safeParse({ keywords: [], hashtags: [] }).success,
    ).toBe(false)
    expect(
      CreateSocialCollectionRequestSchema.safeParse({ keywords: ['a'], placements: ['weibo'] })
        .success,
    ).toBe(false)
    expect(
      CreateSocialCollectionRequestSchema.safeParse({ keywords: ['a'], topicId: 'x' }).success,
    ).toBe(false)
  })
})

describe('SocialVideoSchema', () => {
  const tags = (count: number) => Array.from({ length: count }, (_, i) => `标签${i}`)
  const video = {
    id: ID,
    topicId: null,
    topicName: null,
    platform: 'tiktok',
    placement: 'tiktok-feed',
    market: 'us',
    language: 'en',
    url: 'https://www.tiktok.com/@a/video/1',
    accountName: 'a',
    accountUrl: null,
    title: '标题',
    description: '',
    publishedAt: null,
    durationSec: 15,
    hookSummary: '开场直接展示前后对比',
    hashtags: ['#skincare'],
    contentTags: tags(SOCIAL_CONTENT_TAGS_MIN),
    metrics: { views: null, likes: null, comments: null, shares: null },
    sampleComments: [],
    popularityReason: '对比强烈',
    dataSource: 'search',
    firstCollectionId: ID,
    lastCollectionId: ID,
    firstSeenAt: NOW,
    lastSeenAt: NOW,
  }

  it('内容标签数量在上下限之间', () => {
    expect(SocialVideoSchema.safeParse(video).success).toBe(true)
    expect(
      SocialVideoSchema.safeParse({ ...video, contentTags: tags(SOCIAL_CONTENT_TAGS_MAX) }).success,
    ).toBe(true)
    expect(
      SocialVideoSchema.safeParse({ ...video, contentTags: tags(SOCIAL_CONTENT_TAGS_MIN - 1) })
        .success,
    ).toBe(false)
    expect(
      SocialVideoSchema.safeParse({ ...video, contentTags: tags(SOCIAL_CONTENT_TAGS_MAX + 1) })
        .success,
    ).toBe(false)
  })

  it('拒绝版位与平台不一致', () => {
    expect(SocialVideoSchema.safeParse({ ...video, placement: 'youtube-shorts' }).success).toBe(
      false,
    )
  })
})

describe('SocialVideoListQuerySchema', () => {
  it('默认按发布时间排序，拒绝未知排序与非法时间', () => {
    expect(SocialVideoListQuerySchema.parse({}).sort).toBe('recent')
    expect(SocialVideoListQuerySchema.parse({ sort: 'views' }).sort).toBe('views')
    expect(SocialVideoListQuerySchema.safeParse({ sort: 'likes' }).success).toBe(false)
    expect(SocialVideoListQuerySchema.safeParse({ since: '昨天' }).success).toBe(false)
  })

  it('按版位与标签筛选，标签去除首尾空白', () => {
    const parsed = SocialVideoListQuerySchema.parse({ placement: 'instagram-post', tag: ' 护肤 ' })
    expect(parsed.placement).toBe('instagram-post')
    expect(parsed.tag).toBe('护肤')
    expect(SocialVideoListQuerySchema.safeParse({ tag: '  ' }).success).toBe(false)
  })
})

describe('AudiencePersonaProfileSchema', () => {
  const profile = {
    summary: '以年轻女性为主的护肤爱好者',
    ageRange: '18–34 岁',
    genderSkew: '女性明显偏多',
    regions: ['美国'],
    languages: ['英语'],
    interests: ['护肤'],
    painPoints: ['敏感肌'],
    contentPreferences: ['前后对比'],
    hookPatterns: ['开场直接展示使用效果'],
    pacingPreferences: ['15 秒内快节奏剪辑'],
    tone: '真诚、口语化',
    confidence: 'medium',
    evidence: [{ url: 'https://www.tiktok.com/@a/video/1', note: '评论多提到敏感肌' }],
    caveats: ['评论样本较少'],
  }

  it('接受合法画像', () => {
    expect(AudiencePersonaProfileSchema.parse(profile)).toEqual(profile)
  })

  it('拒绝没有依据、未知置信度与缺少钩子 / 节奏偏好的画像', () => {
    expect(AudiencePersonaProfileSchema.safeParse({ ...profile, evidence: [] }).success).toBe(false)
    expect(
      AudiencePersonaProfileSchema.safeParse({ ...profile, confidence: 'certain' }).success,
    ).toBe(false)
    const { hookPatterns: _hook, ...withoutHook } = profile
    expect(AudiencePersonaProfileSchema.safeParse(withoutHook).success).toBe(false)
    expect(
      AudiencePersonaProfileSchema.safeParse({
        ...profile,
        pacingPreferences: Array.from({ length: 11 }, () => '快'),
      }).success,
    ).toBe(false)
  })
})

describe('AudiencePersonaListQuerySchema', () => {
  it('默认只返回最新版本', () => {
    expect(AudiencePersonaListQuerySchema.parse({}).latest).toBe(true)
    expect(AudiencePersonaListQuerySchema.parse({ latest: 'false' }).latest).toBe(false)
  })
})

describe('CreateAudiencePersonaRequestSchema', () => {
  it('必须指定版位，市场与语言有默认值', () => {
    expect(CreateAudiencePersonaRequestSchema.parse({ placement: 'youtube-shorts' })).toEqual({
      topicId: null,
      placement: 'youtube-shorts',
      market: 'global',
      language: null,
    })
    expect(CreateAudiencePersonaRequestSchema.safeParse({}).success).toBe(false)
  })
})

describe('SocialTrendSummarySchema', () => {
  const summary = {
    summary: '本批次爆款集中在前后对比与成分科普',
    topicDirections: ['敏感肌修护前后对比'],
    hookPatterns: ['开场 1 秒展示结果'],
    topContentTags: [{ tag: '前后对比', count: 5 }],
    copywritingTips: ['标题点出痛点 + 2 个行业 Hashtag'],
    hashtagSuggestions: ['#skincare'],
    postingTimeObservations: ['周末晚间发布的互动更高'],
    placementNotes: [{ placement: 'tiktok-feed', note: '信息流偏好真人出镜' }],
    evidence: [{ url: 'https://www.tiktok.com/@a/video/1', note: '播放量最高' }],
    caveats: [],
    confidence: 'low',
  }

  it('接受合法总结', () => {
    expect(SocialTrendSummarySchema.parse(summary)).toEqual(summary)
  })

  it('拒绝缺少选题方向、依据，未知版位与非法标签次数', () => {
    expect(SocialTrendSummarySchema.safeParse({ ...summary, topicDirections: [] }).success).toBe(
      false,
    )
    expect(SocialTrendSummarySchema.safeParse({ ...summary, evidence: [] }).success).toBe(false)
    expect(
      SocialTrendSummarySchema.safeParse({
        ...summary,
        placementNotes: [{ placement: 'weibo', note: 'x' }],
      }).success,
    ).toBe(false)
    expect(
      SocialTrendSummarySchema.safeParse({
        ...summary,
        topContentTags: [{ tag: '对比', count: 0 }],
      }).success,
    ).toBe(false)
  })

  it('Agent 版本不含 topContentTags', () => {
    const { topContentTags: _tags, ...agentSummary } = summary
    expect(SocialTrendSummaryAgentSchema.parse(summary)).toEqual(agentSummary)
    expect(SocialTrendSummaryAgentSchema.safeParse(agentSummary).success).toBe(true)
  })
})
