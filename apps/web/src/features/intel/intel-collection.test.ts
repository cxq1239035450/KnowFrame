/**
 * @file 采集批次展示配置与请求构造测试
 * @description 覆盖状态标签、采集方式展示（不含引擎名）、轮询判断、评分表校验对象、采集成功但没有内容时的原因说明，以及热点资讯与爆款内容的手动采集请求构造（行业采集配置与企业画像关联、市场与语言、自动拆解的补充维度与检索策略、关键词 / Hashtag / 版位校验）。
 */
import {
  ALL_SOCIAL_PLACEMENTS,
  type BotReview,
  INTEL_MAX_KEYWORD_LENGTH,
  INTEL_MAX_KEYWORDS,
  IntelCollectionStatus,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildCollectionRequest,
  buildSocialCollectionRequest,
  COLLECTION_STATUS_META,
  type CollectionFormValues,
  formatCollector,
  getEmptyCollectionHint,
  getReviewSubject,
  getTrendSummaryView,
  isCollectionActive,
  shouldPollCollection,
  type SocialCollectionFormValues,
} from './intel-collection'

const REVIEW: BotReview = {
  status: 'completed',
  scorecard: null,
  error: null,
  running: false,
  updatedAt: null,
}

const TOPIC_ID = '6f1c1d36-9f43-4a8e-9a53-0b1d5c7a1e01'
const PROFILE_ID = '0b6b2a52-3dc9-4f0e-a935-e3bdce7aa4b2'

describe('展示', () => {
  it('每个状态都有标签', () => {
    Object.values(IntelCollectionStatus).forEach(s =>
      expect(COLLECTION_STATUS_META[s].label).toBeTruthy(),
    )
  })

  it('采集方式只展示角色，不展示引擎名', () => {
    expect(formatCollector({ collector: 'agent' })).toBe('Agent 采集')
    expect(formatCollector({ collector: 'crawler' })).toBe('爬虫采集')
  })
})

describe('isCollectionActive', () => {
  it('采集中、校验中或重新校验执行中需要轮询', () => {
    expect(isCollectionActive({ status: 'collecting', review: REVIEW })).toBe(true)
    expect(isCollectionActive({ status: 'reviewing', review: REVIEW })).toBe(true)
    expect(isCollectionActive({ status: 'completed', review: { ...REVIEW, running: true } })).toBe(
      true,
    )
    expect(isCollectionActive({ status: 'completed', review: REVIEW })).toBe(false)
    expect(isCollectionActive({ status: 'failed', review: REVIEW })).toBe(false)
  })
})

describe('shouldPollCollection', () => {
  it('爆款规律总结执行中也需要轮询', () => {
    const done = { status: 'completed', review: REVIEW } as const
    expect(shouldPollCollection({ ...done, summaryRunning: true })).toBe(true)
    expect(shouldPollCollection({ ...done, summaryRunning: false })).toBe(false)
  })
})

describe('getTrendSummaryView', () => {
  const social = {
    kind: 'social',
    status: 'completed',
    itemCount: 7,
    summaryStatus: 'none',
    summaryRunning: false,
  } as const

  it('热点资讯批次与没有采集到内容的批次不展示总结区', () => {
    expect(getTrendSummaryView({ ...social, kind: 'news' }).state).toBe('hidden')
    expect(getTrendSummaryView({ ...social, itemCount: 0 }).state).toBe('hidden')
    expect(getTrendSummaryView({ ...social, status: 'collecting' }).state).toBe('hidden')
  })

  it('还没有总结时可以生成；执行中不能重复提交，队列任务丢失视为中断', () => {
    expect(getTrendSummaryView(social)).toEqual({ state: 'missing', canRetry: true })
    expect(
      getTrendSummaryView({ ...social, summaryStatus: 'generating', summaryRunning: true }),
    ).toEqual({ state: 'running', canRetry: false })
    expect(getTrendSummaryView({ ...social, summaryStatus: 'generating' })).toEqual({
      state: 'interrupted',
      canRetry: true,
    })
  })

  it('失败或已完成时可以重新生成；采集失败的批次不能', () => {
    expect(getTrendSummaryView({ ...social, summaryStatus: 'failed' })).toEqual({
      state: 'failed',
      canRetry: true,
    })
    expect(getTrendSummaryView({ ...social, summaryStatus: 'completed' })).toEqual({
      state: 'completed',
      canRetry: true,
    })
    expect(
      getTrendSummaryView({ ...social, status: 'failed', summaryStatus: 'failed' }).canRetry,
    ).toBe(false)
  })
})

describe('getReviewSubject', () => {
  it('爆款内容批次使用爆款内容采集的评分维度', () => {
    expect(getReviewSubject({ kind: 'social' })).toBe('intel-social')
    expect(getReviewSubject({ kind: 'news' })).toBe('intel-collection')
  })
})

describe('buildCollectionRequest', () => {
  const BASE: CollectionFormValues = {
    keywords: [],
    market: 'global',
    language: 'any',
  }

  it('去掉重复关键词，未关联配置时 topicId 为 null，“不限”语言为 null', () => {
    expect(buildCollectionRequest({ ...BASE, keywords: ['短剧', ' 短剧 '] })).toEqual({
      ok: true,
      value: {
        keywords: ['短剧'],
        topicId: null,
        profileId: null,
        market: 'global',
        language: null,
      },
    })
  })

  it('携带行业采集配置、市场与语言', () => {
    const result = buildCollectionRequest({
      ...BASE,
      keywords: ['a'],
      topicId: TOPIC_ID,
      profileId: PROFILE_ID,
      market: 'us',
      language: 'en',
    })
    expect(result.ok && result.value).toMatchObject({
      topicId: TOPIC_ID,
      profileId: PROFILE_ID,
      market: 'us',
      language: 'en',
    })
  })

  it('校验关键词数量与长度', () => {
    expect(buildCollectionRequest({ ...BASE, keywords: [' '] })).toEqual({
      ok: false,
      error: '请至少填写一个关键词',
    })
    const many = Array.from({ length: INTEL_MAX_KEYWORDS + 1 }, (_, i) => `k${i}`)
    expect(buildCollectionRequest({ ...BASE, keywords: many }).ok).toBe(false)
    const long = 'a'.repeat(INTEL_MAX_KEYWORD_LENGTH + 1)
    expect(buildCollectionRequest({ ...BASE, keywords: [long] }).ok).toBe(false)
  })
})

describe('buildSocialCollectionRequest', () => {
  const BASE: SocialCollectionFormValues = {
    keywords: [],
    hashtags: [],
    placements: [...ALL_SOCIAL_PLACEMENTS],
    market: 'global',
    language: 'any',
    analysisAspects: ['pacing'],
    searchStrategies: ['exclude-seen', 'rotate-angles'],
  }

  it('规范化关键词与 Hashtag，版位按枚举顺序', () => {
    expect(
      buildSocialCollectionRequest({
        ...BASE,
        topicId: TOPIC_ID,
        profileId: PROFILE_ID,
        keywords: ['护肤', '护肤'],
        hashtags: ['skincare'],
        placements: ['tiktok-feed', 'youtube-shorts'],
        market: 'us',
        language: 'en',
      }),
    ).toEqual({
      ok: true,
      value: {
        topicId: TOPIC_ID,
        profileId: PROFILE_ID,
        keywords: ['护肤'],
        hashtags: ['#skincare'],
        placements: ['youtube-shorts', 'tiktok-feed'],
        market: 'us',
        language: 'en',
        analysisAspects: ['pacing'],
        searchStrategies: ['exclude-seen', 'rotate-angles'],
      },
    })
  })

  it('补充维度可以一个都不选', () => {
    const result = buildSocialCollectionRequest({ ...BASE, keywords: ['a'], analysisAspects: [] })
    expect(result.ok && result.value.analysisAspects).toEqual([])
  })

  it('检索策略可以一个都不选，按固定顺序提交', () => {
    const none = buildSocialCollectionRequest({ ...BASE, keywords: ['a'], searchStrategies: [] })
    expect(none.ok && none.value.searchStrategies).toEqual([])
    const picked = buildSocialCollectionRequest({
      ...BASE,
      keywords: ['a'],
      searchStrategies: ['profile-terms', 'exclude-seen'],
    })
    expect(picked.ok && picked.value.searchStrategies).toEqual(['exclude-seen', 'profile-terms'])
  })

  it('只填 Hashtag 也可以采集', () => {
    const result = buildSocialCollectionRequest({ ...BASE, hashtags: ['#a'] })
    expect(result.ok && result.value).toMatchObject({
      topicId: null,
      profileId: null,
      keywords: [],
      language: null,
    })
  })

  it('校验关键词或 Hashtag、无效 Hashtag 与版位', () => {
    expect(buildSocialCollectionRequest(BASE)).toEqual({
      ok: false,
      error: '至少填写一个关键词或 Hashtag',
    })
    expect(buildSocialCollectionRequest({ ...BASE, hashtags: ['a b'] })).toEqual({
      ok: false,
      error: '无效的 Hashtag：a b',
    })
    expect(buildSocialCollectionRequest({ ...BASE, keywords: ['a'], placements: [] })).toEqual({
      ok: false,
      error: '请至少选择一个版位',
    })
    expect(buildSocialCollectionRequest({ ...BASE, keywords: ['a'], topicId: 'bad' })).toEqual({
      ok: false,
      error: '采集参数不合法',
    })
  })
})

describe('getEmptyCollectionHint', () => {
  it('采集成功但没有内容时说明原因，其他情况为 null', () => {
    expect(getEmptyCollectionHint({ kind: 'social', status: 'completed', itemCount: 0 })).toEqual({
      reason: 'Agent 未搜到符合版位要求的内容',
      advice: expect.stringContaining('检索策略'),
    })
    expect(
      getEmptyCollectionHint({ kind: 'news', status: 'completed', itemCount: 0 })?.reason,
    ).toBe('没有采集到符合要求的资料')
    expect(getEmptyCollectionHint({ kind: 'social', status: 'completed', itemCount: 3 })).toBeNull()
    expect(
      getEmptyCollectionHint({ kind: 'social', status: 'collecting', itemCount: 0 }),
    ).toBeNull()
    expect(getEmptyCollectionHint({ kind: 'social', status: 'failed', itemCount: 0 })).toBeNull()
  })
})
