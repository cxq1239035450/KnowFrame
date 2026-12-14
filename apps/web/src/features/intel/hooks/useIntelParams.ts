/**
 * @file 情报中心地址参数
 * @description 把当前标签页（热点资讯 / 爆款内容 / 用户画像 / 采集批次 / 行业采集配置）、打开的采集批次、结果列表按批次过滤（batch，与打开批次详情的 collection 分开）、爆款内容详情与画像历史版本分组（行业采集配置 × 版位 × 市场 × 语言）保存在 URL 查询参数中（tab、collection、batch、video、historyTopic、historyPlacement、historyMarket、historyLanguage）；未关联配置与不限语言时不写对应参数。
 */
import { findOutputLanguage, findPublishMarket, SocialPlacement } from '@knowframe/shared'
import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import type { PersonaGroup } from '../audience-persona'

export const INTEL_TABS = ['news', 'videos', 'personas', 'collections', 'topics'] as const
export type IntelTab = (typeof INTEL_TABS)[number]

/** 旧链接中的标签页名称 */
const LEGACY_TABS: ReadonlyMap<string, IntelTab> = new Map<string, IntelTab>([
  ['items', 'news'],
  ['targets', 'topics'],
])

export function parseIntelTab(value: string | null): IntelTab {
  const legacy = value === null ? undefined : LEGACY_TABS.get(value)
  return legacy ?? INTEL_TABS.find(tab => tab === value) ?? 'news'
}

export interface PersonaHistoryParams {
  topic: string | null
  placement: string | null
  market: string | null
  language: string | null
}

/** 版位与市场合法时才打开历史版本；语言不合法或缺省视为不限 */
export function parsePersonaHistory(params: PersonaHistoryParams): PersonaGroup | undefined {
  const placement = Object.values(SocialPlacement).find(value => value === params.placement)
  const market = params.market ? findPublishMarket(params.market)?.id : undefined
  if (!placement || !market) return undefined
  return {
    topicId: params.topic || null,
    placement,
    market,
    language: params.language ? (findOutputLanguage(params.language)?.id ?? null) : null,
  }
}

type ParamKey =
  | 'tab'
  | 'collection'
  | 'batch'
  | 'video'
  | 'historyTopic'
  | 'historyPlacement'
  | 'historyMarket'
  | 'historyLanguage'

export interface IntelParams {
  tab: IntelTab
  collectionId: string | undefined
  /** 热点资讯与爆款内容只显示这个采集批次的结果 */
  batchId: string | undefined
  videoId: string | undefined
  personaHistory: PersonaGroup | undefined
  setTab: (tab: IntelTab) => void
  openCollection: (id: string | undefined) => void
  clearBatch: () => void
  openVideo: (id: string | undefined) => void
  openPersonaHistory: (group: PersonaGroup | undefined) => void
}

export function useIntelParams(): IntelParams {
  const [params, setParams] = useSearchParams()

  const update = useCallback(
    (changes: Partial<Record<ParamKey, string | null | undefined>>) =>
      setParams(previous => {
        const next = new URLSearchParams(previous)
        Object.entries(changes).forEach(([key, value]) => {
          if (value) next.set(key, value)
          else next.delete(key)
        })
        return next
      }),
    [setParams],
  )

  return useMemo(
    () => ({
      tab: parseIntelTab(params.get('tab')),
      collectionId: params.get('collection') ?? undefined,
      batchId: params.get('batch') ?? undefined,
      videoId: params.get('video') ?? undefined,
      personaHistory: parsePersonaHistory({
        topic: params.get('historyTopic'),
        placement: params.get('historyPlacement'),
        market: params.get('historyMarket'),
        language: params.get('historyLanguage'),
      }),
      setTab: tab => update({ tab }),
      openCollection: id => update({ collection: id }),
      clearBatch: () => update({ batch: undefined }),
      openVideo: id => update({ video: id }),
      openPersonaHistory: group =>
        update({
          historyTopic: group?.topicId,
          historyPlacement: group?.placement,
          historyMarket: group?.market,
          historyLanguage: group?.language,
        }),
    }),
    [params, update],
  )
}
