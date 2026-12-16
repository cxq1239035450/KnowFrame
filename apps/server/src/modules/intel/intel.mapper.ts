/**
 * @file 情报映射
 * @description 把情报资料、采集批次、行业采集配置、爆款内容与用户画像实体显式映射为共享包中的对外结构；批次的 bot 校验是否执行中、批次、内容与画像所属行业采集配置的名称由调用方查询后传入。
 */
import type {
  AudiencePersona,
  IntelCollection,
  IntelItem,
  IntelTopic,
  SocialVideo,
} from '@knowframe/shared'
import type { IntelAudiencePersonaEntity } from './entities/intel-audience-persona.entity'
import type { IntelCollectionEntity } from './entities/intel-collection.entity'
import type { IntelItemEntity } from './entities/intel-item.entity'
import type { IntelSocialVideoEntity } from './entities/intel-social-video.entity'
import type { IntelTopicEntity } from './entities/intel-topic.entity'

export function toIntelItemView(entity: IntelItemEntity): IntelItem {
  return {
    id: entity.id,
    collectionId: entity.collectionId,
    topicId: entity.topicId,
    market: entity.market,
    language: entity.language,
    title: entity.title,
    content: entity.content,
    contentHash: entity.contentHash,
    provenance: {
      sourceType: entity.sourceType,
      sourceUrl: entity.sourceUrl,
      sourceName: entity.sourceName,
      fetchedAt: entity.fetchedAt.toISOString(),
      publishedAt: entity.publishedAt?.toISOString() ?? null,
      market: entity.market,
      language: entity.language,
      topicId: entity.topicId,
    },
    createdAt: entity.createdAt.toISOString(),
  }
}

/** 校验与爆款规律总结的队列任务是否仍在排队或执行，由调用方查询队列后传入 */
export interface CollectionRuntime {
  reviewRunning: boolean
  summaryRunning: boolean
}

export function toIntelCollectionView(
  entity: IntelCollectionEntity,
  runtime: CollectionRuntime,
  topicName: string | null,
): IntelCollection {
  return {
    id: entity.id,
    kind: entity.kind,
    trigger: entity.trigger,
    topicId: entity.topicId,
    topicName,
    profileId: entity.profileId,
    keywords: entity.keywords,
    hashtags: entity.hashtags,
    sourceTypes: entity.sourceTypes,
    placements: entity.placements,
    analysisAspects: entity.analysisAspects,
    searchStrategies: entity.searchStrategies,
    market: entity.market,
    language: entity.language,
    collector: entity.collector,
    engine: entity.engine,
    status: entity.status,
    error: entity.error,
    itemCount: entity.itemCount,
    newItemCount: entity.newItemCount,
    review: {
      status: entity.reviewStatus,
      scorecard: entity.reviewScorecard,
      error: entity.reviewError,
      running: runtime.reviewRunning,
      updatedAt: entity.reviewUpdatedAt?.toISOString() ?? null,
    },
    candidateCount: entity.candidateCount,
    personaCount: entity.personaCount,
    summaryStatus: entity.summaryStatus,
    summaryRunning: runtime.summaryRunning,
    trendSummary: entity.trendSummary,
    summaryError: entity.summaryError,
    summaryCandidateId: entity.summaryCandidateId,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

/** nextScheduledAt 由定时采集服务按总开关、频率与时区计算 */
export function toIntelTopicView(
  entity: IntelTopicEntity,
  nextScheduledAt: Date | null,
): IntelTopic {
  return {
    id: entity.id,
    name: entity.name,
    keywords: entity.keywords,
    hashtags: entity.hashtags,
    placements: entity.placements,
    market: entity.market,
    language: entity.language,
    enabled: entity.enabled,
    analysisAspects: entity.analysisAspects,
    searchStrategies: entity.searchStrategies,
    scheduleFrequency: entity.scheduleFrequency,
    scheduleTimes: entity.scheduleTimes,
    scheduleWeekdays: entity.scheduleWeekdays,
    collectNews: entity.collectNews,
    collectSocial: entity.collectSocial,
    nextScheduledAt: nextScheduledAt?.toISOString() ?? null,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

export function toSocialVideoView(
  entity: IntelSocialVideoEntity,
  topicName: string | null,
): SocialVideo {
  return {
    id: entity.id,
    topicId: entity.topicId,
    topicName,
    platform: entity.platform,
    placement: entity.placement,
    market: entity.market,
    language: entity.language,
    url: entity.url,
    accountName: entity.accountName,
    accountUrl: entity.accountUrl,
    title: entity.title,
    description: entity.description,
    publishedAt: entity.publishedAt?.toISOString() ?? null,
    durationSec: entity.durationSec,
    hookSummary: entity.hookSummary,
    hashtags: entity.hashtags,
    contentTags: entity.contentTags,
    metrics: {
      views: entity.views,
      likes: entity.likes,
      comments: entity.comments,
      shares: entity.shares,
    },
    sampleComments: entity.sampleComments,
    popularityReason: entity.popularityReason,
    dataSource: entity.dataSource,
    firstCollectionId: entity.firstCollectionId,
    lastCollectionId: entity.lastCollectionId,
    firstSeenAt: entity.firstSeenAt.toISOString(),
    lastSeenAt: entity.lastSeenAt.toISOString(),
  }
}

export function toAudiencePersonaView(
  entity: IntelAudiencePersonaEntity,
  topicName: string | null,
): AudiencePersona {
  return {
    id: entity.id,
    topicId: entity.topicId,
    topicName,
    placement: entity.placement,
    platform: entity.platform,
    market: entity.market,
    language: entity.language,
    version: entity.version,
    status: entity.status,
    profile: entity.profile,
    error: entity.error,
    engine: entity.engine,
    collectionId: entity.collectionId,
    videoCount: entity.videoCount,
    candidateId: entity.candidateId,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}
