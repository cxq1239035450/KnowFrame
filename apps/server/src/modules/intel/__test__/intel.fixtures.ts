/**
 * @file 情报测试数据
 * @description 构造采集批次、情报资料、行业采集配置、爆款内容与受众画像实体的测试样例，采集器使用的配置替身、入库审批服务替身与爆款规律总结服务的组装函数，供情报模块的单元测试共用。
 */
import {
  ALL_SOCIAL_SEARCH_STRATEGIES,
  ALL_VIDEO_ANALYSIS_ASPECTS,
  AudiencePersonaStatus,
  BotReviewStatus,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelCollector,
  IntelScheduleFrequency,
  IntelSourceType,
  IntelTrigger,
  OutputLanguage,
  PublishMarket,
  SOCIAL_PLACEMENT_PLATFORM,
  SocialPlacement,
  SocialVideoSource,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import type { SubmitKnowledgeCandidateInput } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { fakeConfig, type FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { IntelAudiencePersonaEntity } from '../entities/intel-audience-persona.entity'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelItemEntity } from '../entities/intel-item.entity'
import type { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import { socialUrlKey } from '../social/social-url'
import { TrendSummaryService } from '../summaries/trend-summary.service'

export function collectorConfig(
  overrides: Record<string, unknown> = {},
): ReturnType<typeof fakeConfig> {
  return fakeConfig({
    INTEL_COLLECTOR: IntelCollector.AGENT,
    CRAWLER_PROVIDER: 'firecrawl',
    INTEL_MAX_ITEMS: 10,
    INTEL_COLLECT_TIMEOUT_MS: 1000,
    ...overrides,
  })
}

/** 热门视频与用户画像相关服务使用的配置替身 */
export function socialConfig(
  overrides: Record<string, unknown> = {},
): ReturnType<typeof fakeConfig> {
  return fakeConfig({
    INTEL_SOCIAL_MAX_VIDEOS: 20,
    INTEL_SOCIAL_TIMEOUT_MS: 1000,
    INTEL_PERSONA_MAX_VIDEOS: 30,
    INTEL_PERSONA_TIMEOUT_MS: 1000,
    INTEL_SUMMARY_TIMEOUT_MS: 1000,
    INTEL_SCHEDULE_ENABLED: false,
    INTEL_SCHEDULE_TZ: 'Asia/Shanghai',
    RAKAZO_REVIEW_TIMEOUT_MS: 1000,
    ...overrides,
  })
}

export function collectionRow(
  overrides: Partial<IntelCollectionEntity> = {},
): Partial<IntelCollectionEntity> {
  return {
    kind: IntelCollectionKind.NEWS,
    trigger: IntelTrigger.MANUAL,
    scheduleKey: null,
    topicId: null,
    profileId: null,
    keywords: ['手表'],
    hashtags: [],
    sourceTypes: [IntelSourceType.INDUSTRY],
    placements: [],
    analysisAspects: [],
    searchStrategies: [],
    market: PublishMarket.GLOBAL,
    language: null,
    videoIds: [],
    collector: IntelCollector.AGENT,
    engine: null,
    status: IntelCollectionStatus.COLLECTING,
    error: null,
    itemCount: 0,
    newItemCount: 0,
    reviewStatus: BotReviewStatus.PENDING,
    reviewScorecard: null,
    reviewError: null,
    reviewAttempt: 0,
    reviewUpdatedAt: null,
    candidateCount: 0,
    personaCount: 0,
    summaryStatus: TrendSummaryStatus.NONE,
    summaryAttempt: 0,
    trendSummary: null,
    summaryError: null,
    summaryCandidateId: null,
    ...overrides,
  }
}

/** 入库审批服务替身：每个幂等键返回候选 id cand-<序号> */
export function fakeCandidates(): { submit: jest.Mock } {
  return {
    submit: jest.fn(async (inputs: SubmitKnowledgeCandidateInput[]) => ({
      created: inputs.length,
      candidateIds: new Map(inputs.map((input, index) => [input.sourceKey, `cand-${index + 1}`])),
    })),
  }
}

export const OWNER_PROFILE_ID = '00000000-0000-4000-8000-0000000000e1'

/** 企业画像查询替身，以 fallback 模拟当前工作空间，传 null 模拟原企业不可用 */
export function fakeEnterpriseOwner(fallback: string | null = OWNER_PROFILE_ID): {
  resolveKnowledgeOwner: jest.Mock
} {
  return {
    resolveKnowledgeOwner: jest.fn(async (profileId: string | null) => profileId ?? fallback),
  }
}

export interface TrendSummaryDeps {
  collections: InMemoryRepository<IntelCollectionEntity>
  queue: FakeQueue
  videos?: InMemoryRepository<IntelSocialVideoEntity>
  topics?: InMemoryRepository<IntelTopicEntity>
  agent?: MockAgentAdapter
  candidates?: { submit: jest.Mock }
  enterpriseProfiles?: { resolveKnowledgeOwner: jest.Mock }
}

/** 用内存仓储与 mock Agent 组装爆款规律总结服务 */
export function trendSummaryServiceOf(deps: TrendSummaryDeps): TrendSummaryService {
  return new TrendSummaryService(
    deps.collections as never,
    (deps.videos ?? new InMemoryRepository<IntelSocialVideoEntity>()) as never,
    (deps.topics ?? new InMemoryRepository<IntelTopicEntity>()) as never,
    deps.queue as never,
    deps.agent ?? new MockAgentAdapter(),
    (deps.candidates ?? fakeCandidates()) as never,
    socialConfig() as never,
    (deps.enterpriseProfiles ?? fakeEnterpriseOwner()) as never,
  )
}

/** 手动发起的爆款内容采集批次 */
export function socialCollectionRow(
  topicId: string | null,
  overrides: Partial<IntelCollectionEntity> = {},
): Partial<IntelCollectionEntity> {
  return collectionRow({
    kind: IntelCollectionKind.SOCIAL,
    trigger: IntelTrigger.MANUAL,
    topicId,
    keywords: ['户外电源'],
    hashtags: ['#camping'],
    sourceTypes: [],
    placements: [SocialPlacement.TIKTOK_FEED, SocialPlacement.YOUTUBE_SHORTS],
    analysisAspects: [...ALL_VIDEO_ANALYSIS_ASPECTS],
    searchStrategies: [...ALL_SOCIAL_SEARCH_STRATEGIES],
    market: PublishMarket.US,
    language: OutputLanguage.EN,
    ...overrides,
  })
}

export function itemRow(
  collectionId: string,
  index: number,
  overrides: Partial<IntelItemEntity> = {},
): Partial<IntelItemEntity> {
  return {
    collectionId,
    title: `资料 ${index}`,
    content: `正文 ${index}`,
    contentHash: `hash-${index}`,
    sourceType: IntelSourceType.INDUSTRY,
    sourceUrl: `https://example.com/${index}`,
    sourceName: '示例',
    fetchedAt: new Date('2026-01-01T00:00:00.000Z'),
    publishedAt: null,
    ...overrides,
  }
}

export function topicRow(
  name: string,
  overrides: Partial<IntelTopicEntity> = {},
): Partial<IntelTopicEntity> {
  return {
    name,
    nameKey: name.toLowerCase(),
    keywords: ['户外电源'],
    hashtags: ['#camping'],
    placements: [SocialPlacement.TIKTOK_FEED, SocialPlacement.YOUTUBE_SHORTS],
    market: PublishMarket.US,
    language: OutputLanguage.EN,
    enabled: true,
    analysisAspects: [...ALL_VIDEO_ANALYSIS_ASPECTS],
    searchStrategies: [...ALL_SOCIAL_SEARCH_STRATEGIES],
    scheduleFrequency: IntelScheduleFrequency.DAILY,
    scheduleTimes: ['08:00'],
    scheduleWeekdays: [1],
    collectNews: true,
    collectSocial: true,
    ...overrides,
  }
}

export function videoRow(
  topicId: string | null,
  index: number,
  overrides: Partial<IntelSocialVideoEntity> = {},
): Partial<IntelSocialVideoEntity> {
  const placement = overrides.placement ?? SocialPlacement.TIKTOK_FEED
  const platform = overrides.platform ?? SOCIAL_PLACEMENT_PLATFORM[placement]
  const url = overrides.url ?? `https://www.tiktok.com/@brand/video/${index}`
  return {
    topicId,
    platform,
    placement,
    market: PublishMarket.US,
    language: OutputLanguage.EN,
    url,
    urlKey: socialUrlKey(platform, url),
    accountName: 'brand',
    accountUrl: null,
    title: `视频 ${index}`,
    description: '',
    publishedAt: null,
    durationSec: 30,
    hookSummary: `开场钩子 ${index}`,
    hashtags: ['#camping'],
    contentTags: Array.from({ length: 10 }, (_, tag) => `标签${tag + 1}`),
    views: 1000 * index,
    likes: null,
    comments: null,
    shares: null,
    sampleComments: [`评论 ${index}`],
    popularityReason: '',
    dataSource: SocialVideoSource.SEARCH,
    firstCollectionId: 'c0',
    lastCollectionId: 'c0',
    firstSeenAt: new Date('2026-01-01T00:00:00.000Z'),
    lastSeenAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }
}

export function personaRow(
  topicId: string | null,
  overrides: Partial<IntelAudiencePersonaEntity> = {},
): Partial<IntelAudiencePersonaEntity> {
  const placement = overrides.placement ?? SocialPlacement.TIKTOK_FEED
  const language = overrides.language === undefined ? OutputLanguage.EN : overrides.language
  return {
    topicId,
    topicKey: topicId ?? 'general',
    placement,
    platform: SOCIAL_PLACEMENT_PLATFORM[placement],
    market: PublishMarket.US,
    language,
    languageKey: language ?? 'any',
    version: 1,
    status: AudiencePersonaStatus.GENERATING,
    profile: null,
    error: null,
    engine: null,
    collectionId: null,
    videoCount: 0,
    candidateId: null,
    ...overrides,
  }
}
