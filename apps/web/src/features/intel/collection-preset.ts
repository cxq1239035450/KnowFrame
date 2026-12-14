/**
 * @file 新建采集预填
 * @description 新建采集抽屉的预填内容：从行业采集配置“立即采集”时带入该配置的检索参数，从失败或没有内容的批次“重新采集”时带入原批次的类型与参数；只生成表单初始值，用户仍可修改，提交仍走表单校验；纯函数。
 */
import {
  type IntelCollection,
  IntelCollectionKind,
  INTEL_MAX_KEYWORDS,
  type IntelTopic,
} from '@knowframe/shared'
import type { CollectionFormValues, SocialCollectionFormValues } from './intel-collection'
import { toTopicSearchPrefill } from './intel-topic-form'
import { toLanguageChoice } from './social-labels'

export interface CollectionPreset {
  kind: IntelCollectionKind
  news: Partial<CollectionFormValues>
  social: Partial<SocialCollectionFormValues>
}

/** 行业采集配置同时用于热点资讯与爆款内容，两种表单都预填，默认打开爆款内容 */
export function presetFromTopic(topic: IntelTopic): CollectionPreset {
  const prefill = toTopicSearchPrefill(topic)
  const keywords = prefill.keywords.slice(0, INTEL_MAX_KEYWORDS)
  return {
    kind: IntelCollectionKind.SOCIAL,
    news: { topicId: topic.id, keywords, market: prefill.market, language: prefill.language },
    social: { ...prefill, topicId: topic.id, keywords },
  }
}

export function presetFromCollection(collection: IntelCollection): CollectionPreset {
  const topic = collection.topicId ? { topicId: collection.topicId } : {}
  const keywords = collection.keywords.slice(0, INTEL_MAX_KEYWORDS)
  const language = toLanguageChoice(collection.language)
  const news = { ...topic, keywords, market: collection.market, language }
  if (collection.kind === IntelCollectionKind.NEWS)
    return { kind: collection.kind, news, social: {} }
  return {
    kind: collection.kind,
    news,
    social: {
      ...news,
      hashtags: [...collection.hashtags],
      placements: [...collection.placements],
      analysisAspects: [...collection.analysisAspects],
      searchStrategies: [...collection.searchStrategies],
    },
  }
}
