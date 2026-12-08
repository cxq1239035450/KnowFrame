/**
 * @file 采集批次展示配置与请求构造
 * @description 采集批次的状态与采集方式展示、是否仍在进行（需要轮询）的判断、爆款规律总结的展示状态与能否重新生成、评分表对应的校验对象，以及把热点资讯与爆款内容的手动采集表单（可关联行业采集配置，含市场与语言）转换为请求体并给出校验提示；纯函数。
 */
import {
  ALL_SOCIAL_PLACEMENTS,
  type CreateIntelCollectionRequest,
  CreateIntelCollectionRequestSchema,
  type CreateSocialCollectionRequest,
  CreateSocialCollectionRequestSchema,
  INTEL_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_HASHTAGS,
  type IntelCollection,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelCollector,
  type PublishMarket,
  ScorecardSubject,
  type SocialPlacement,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { buildSearchTerms, NEED_KEYWORD_OR_HASHTAG } from './search-terms'
import { fromLanguageChoice, type LanguageChoice } from './social-labels'

export interface TagMeta {
  label: string
  color: string
}

export const COLLECTION_STATUS_META: Record<IntelCollectionStatus, TagMeta> = {
  [IntelCollectionStatus.COLLECTING]: { label: '采集中', color: 'processing' },
  [IntelCollectionStatus.REVIEWING]: { label: 'bot 校验中', color: 'processing' },
  [IntelCollectionStatus.COMPLETED]: { label: '已完成', color: 'success' },
  [IntelCollectionStatus.FAILED]: { label: '失败', color: 'error' },
}

export const COLLECTOR_LABELS: Record<IntelCollector, string> = {
  [IntelCollector.AGENT]: 'Agent',
  [IntelCollector.CRAWLER]: '爬虫',
}

export function formatCollector(collection: Pick<IntelCollection, 'collector' | 'engine'>): string {
  const label = COLLECTOR_LABELS[collection.collector]
  return collection.engine ? `${label} · ${collection.engine}` : label
}

/** 采集或 bot 校验仍在进行，需要轮询 */
export function isCollectionActive(
  collection: Pick<IntelCollection, 'status' | 'review'>,
): boolean {
  return (
    collection.status === IntelCollectionStatus.COLLECTING ||
    collection.status === IntelCollectionStatus.REVIEWING ||
    collection.review.running
  )
}

/** 采集、bot 校验或爆款规律总结仍在进行，详情与列表需要轮询 */
export function shouldPollCollection(
  collection: Pick<IntelCollection, 'status' | 'review' | 'summaryRunning'>,
): boolean {
  return isCollectionActive(collection) || collection.summaryRunning
}

/** hidden 不展示总结区；missing 为采集成功但还没有生成过总结 */
export type TrendSummaryState =
  'hidden' | 'missing' | 'running' | 'interrupted' | 'failed' | 'completed'

export interface TrendSummaryView {
  state: TrendSummaryState
  /** 可以（重新）生成总结：采集成功、有内容且总结不在执行中 */
  canRetry: boolean
}

export function getTrendSummaryView(
  collection: Pick<
    IntelCollection,
    'kind' | 'status' | 'itemCount' | 'summaryStatus' | 'summaryRunning'
  >,
): TrendSummaryView {
  if (collection.kind !== IntelCollectionKind.SOCIAL) return { state: 'hidden', canRetry: false }
  const collected =
    collection.status === IntelCollectionStatus.REVIEWING ||
    collection.status === IntelCollectionStatus.COMPLETED
  const retryable = collected && collection.itemCount > 0
  switch (collection.summaryStatus) {
    case TrendSummaryStatus.GENERATING:
      return collection.summaryRunning
        ? { state: 'running', canRetry: false }
        : { state: 'interrupted', canRetry: retryable }
    case TrendSummaryStatus.FAILED:
      return { state: 'failed', canRetry: retryable }
    case TrendSummaryStatus.COMPLETED:
      return { state: 'completed', canRetry: retryable }
    default:
      return retryable ? { state: 'missing', canRetry: true } : { state: 'hidden', canRetry: false }
  }
}

export interface CollectionFormValues {
  topicId?: string
  keywords: string[]
  market: PublishMarket
  language: LanguageChoice
}

export type CollectionRequestResult =
  { ok: true; value: CreateIntelCollectionRequest } | { ok: false; error: string }

export function buildCollectionRequest(values: CollectionFormValues): CollectionRequestResult {
  const terms = buildSearchTerms(
    { keywords: values.keywords, hashtags: [] },
    { maxKeywords: INTEL_MAX_KEYWORDS, maxHashtags: 0 },
  )
  if (!terms.ok) {
    return {
      ok: false,
      error: terms.error === NEED_KEYWORD_OR_HASHTAG ? '请至少填写一个关键词' : terms.error,
    }
  }
  const parsed = CreateIntelCollectionRequestSchema.safeParse({
    keywords: terms.keywords,
    topicId: values.topicId ?? null,
    market: values.market,
    language: fromLanguageChoice(values.language),
  })
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: '采集参数不合法' }
}

export interface SocialCollectionFormValues {
  topicId?: string
  keywords: string[]
  hashtags: string[]
  placements: SocialPlacement[]
  market: PublishMarket
  language: LanguageChoice
}

export type SocialCollectionRequestResult =
  { ok: true; value: CreateSocialCollectionRequest } | { ok: false; error: string }

export function buildSocialCollectionRequest(
  values: SocialCollectionFormValues,
): SocialCollectionRequestResult {
  const terms = buildSearchTerms(values, {
    maxKeywords: INTEL_MAX_KEYWORDS,
    maxHashtags: INTEL_TOPIC_MAX_HASHTAGS,
  })
  if (!terms.ok) return terms
  const placements = ALL_SOCIAL_PLACEMENTS.filter(placement =>
    values.placements.includes(placement),
  )
  if (placements.length === 0) return { ok: false, error: '请至少选择一个版位' }
  const parsed = CreateSocialCollectionRequestSchema.safeParse({
    topicId: values.topicId ?? null,
    keywords: terms.keywords,
    hashtags: terms.hashtags,
    placements,
    market: values.market,
    language: fromLanguageChoice(values.language),
  })
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: '采集参数不合法' }
}

/** 爆款内容批次使用爆款内容采集的评分维度 */
export function getReviewSubject(collection: Pick<IntelCollection, 'kind'>): ScorecardSubject {
  return collection.kind === IntelCollectionKind.SOCIAL
    ? ScorecardSubject.INTEL_SOCIAL
    : ScorecardSubject.INTEL_COLLECTION
}
