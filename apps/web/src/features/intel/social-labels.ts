/**
 * @file 爆款内容、用户画像与行业采集配置展示配置
 * @description 社媒平台、平台版位、采集批次类型与触发方式、画像置信度与状态、内容数据依据、排序方式的中文名和标签颜色，目标市场与内容语言的中文名（语言为 null 时显示“不限”），以及对应的下拉选项、按平台分组的版位选项和“不限语言”选项与 null 之间的换算；纯配置与纯函数，所有映射按枚举穷举。
 */
import {
  ALL_SOCIAL_PLACEMENTS,
  AudiencePersonaStatus,
  findOutputLanguage,
  findPublishMarket,
  IntelCollectionKind,
  IntelTrigger,
  OUTPUT_LANGUAGE_OPTIONS,
  type OutputLanguage,
  PersonaConfidence,
  placementsOfPlatform,
  PUBLISH_MARKETS,
  type PublishMarket,
  SOCIAL_PLACEMENT_LABELS,
  SOCIAL_PLACEMENT_PLATFORM,
  type SocialPlacement,
  SocialPlatform,
  SocialVideoSort,
  SocialVideoSource,
} from '@knowframe/shared'
import type { TagMeta } from './intel-collection'

export const PLATFORM_META: Record<SocialPlatform, TagMeta> = {
  [SocialPlatform.TIKTOK]: { label: 'TikTok', color: 'magenta' },
  [SocialPlatform.YOUTUBE]: { label: 'YouTube', color: 'red' },
  [SocialPlatform.FACEBOOK]: { label: 'Facebook', color: 'blue' },
  [SocialPlatform.INSTAGRAM]: { label: 'Instagram', color: 'purple' },
}

/** 版位标签沿用所属平台的颜色 */
export function getPlacementMeta(placement: SocialPlacement): TagMeta {
  return {
    label: SOCIAL_PLACEMENT_LABELS[placement],
    color: PLATFORM_META[SOCIAL_PLACEMENT_PLATFORM[placement]].color,
  }
}

export const COLLECTION_KIND_META: Record<IntelCollectionKind, TagMeta> = {
  [IntelCollectionKind.NEWS]: { label: '热点资讯', color: 'blue' },
  [IntelCollectionKind.SOCIAL]: { label: '爆款内容', color: 'magenta' },
}

export const TRIGGER_META: Record<IntelTrigger, TagMeta> = {
  [IntelTrigger.MANUAL]: { label: '手动', color: 'default' },
  [IntelTrigger.SCHEDULE]: { label: '定时', color: 'cyan' },
}

export const CONFIDENCE_META: Record<PersonaConfidence, TagMeta> = {
  [PersonaConfidence.LOW]: { label: '置信度低', color: 'orange' },
  [PersonaConfidence.MEDIUM]: { label: '置信度中', color: 'gold' },
  [PersonaConfidence.HIGH]: { label: '置信度高', color: 'green' },
}

export const PERSONA_STATUS_META: Record<AudiencePersonaStatus, TagMeta> = {
  [AudiencePersonaStatus.GENERATING]: { label: '推断中', color: 'processing' },
  [AudiencePersonaStatus.COMPLETED]: { label: '已完成', color: 'success' },
  [AudiencePersonaStatus.FAILED]: { label: '失败', color: 'error' },
}

export const VIDEO_SOURCE_META: Record<SocialVideoSource, TagMeta & { hint: string }> = {
  [SocialVideoSource.PAGE]: {
    label: '页面核对',
    color: 'green',
    hint: 'Agent 打开了内容页面，数据按页面核对',
  },
  [SocialVideoSource.SEARCH]: {
    label: '搜索摘录',
    color: 'default',
    hint: '内容页面没能打开，数据来自搜索结果中的页面摘录，拿不到的留空',
  },
}

export const VIDEO_SORT_LABELS: Record<SocialVideoSort, string> = {
  [SocialVideoSort.RECENT]: '最新',
  [SocialVideoSort.VIEWS]: '播放量',
}

export const ALL_PLATFORMS: readonly SocialPlatform[] = Object.values(SocialPlatform)

export const PLATFORM_OPTIONS = ALL_PLATFORMS.map(value => ({
  value,
  label: PLATFORM_META[value].label,
}))

export const PLACEMENT_OPTIONS = ALL_SOCIAL_PLACEMENTS.map(value => ({
  value,
  label: SOCIAL_PLACEMENT_LABELS[value],
}))

export interface PlacementGroup {
  platform: SocialPlatform
  label: string
  options: { value: SocialPlacement; label: string }[]
}

/** 按平台分组的版位选项，用于复选框分组与下拉分组 */
export const PLACEMENT_GROUPS: readonly PlacementGroup[] = ALL_PLATFORMS.map(platform => ({
  platform,
  label: PLATFORM_META[platform].label,
  options: placementsOfPlatform(platform).map(value => ({
    value,
    label: SOCIAL_PLACEMENT_LABELS[value],
  })),
}))

/** 某个平台下的版位选项；未选平台时为全部版位 */
export function getPlacementOptions(
  platform: SocialPlatform | undefined,
): { value: SocialPlacement; label: string }[] {
  if (!platform) return PLACEMENT_OPTIONS
  return PLACEMENT_OPTIONS.filter(option => SOCIAL_PLACEMENT_PLATFORM[option.value] === platform)
}

export const COLLECTION_KIND_OPTIONS = Object.values(IntelCollectionKind).map(value => ({
  value,
  label: COLLECTION_KIND_META[value].label,
}))

export const VIDEO_SORT_OPTIONS = Object.values(SocialVideoSort).map(value => ({
  value,
  label: VIDEO_SORT_LABELS[value],
}))

export const MARKET_OPTIONS: { value: PublishMarket; label: string }[] = PUBLISH_MARKETS.map(
  market => ({ value: market.id, label: market.label }),
)

export const LANGUAGE_OPTIONS: { value: OutputLanguage; label: string }[] =
  OUTPUT_LANGUAGE_OPTIONS.map(language => ({ value: language.id, label: language.label }))

/** 表单中“不限语言”的取值；下拉框不能用 null 作为选项值，提交时换算回 null */
export const ANY_LANGUAGE = 'any'
export type LanguageChoice = OutputLanguage | typeof ANY_LANGUAGE

export const LANGUAGE_CHOICE_OPTIONS: { value: LanguageChoice; label: string }[] = [
  { value: ANY_LANGUAGE, label: '不限' },
  ...LANGUAGE_OPTIONS,
]

export function toLanguageChoice(language: OutputLanguage | null): LanguageChoice {
  return language ?? ANY_LANGUAGE
}

export function fromLanguageChoice(choice: LanguageChoice | undefined): OutputLanguage | null {
  return choice === undefined || choice === ANY_LANGUAGE ? null : choice
}

export function formatMarket(market: PublishMarket): string {
  return findPublishMarket(market)?.label ?? market
}

export function formatLanguage(language: OutputLanguage | null): string {
  if (language === null) return '不限'
  return findOutputLanguage(language)?.label ?? language
}

/** 未关联行业采集配置的画像或内容显示为“通用” */
export function formatTopicName(topicName: string | null): string {
  return topicName ?? '通用'
}
