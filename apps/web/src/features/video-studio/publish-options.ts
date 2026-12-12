/**
 * @file 发布平台表单选项与提示
 * @description 由共享的发布平台画像推导生成表单的选项（按平台分组的投放位置、市场、语言、时长、画幅）、所选投放位置的推荐规格与提示，以及生成记录的平台展示文案；纯函数，不依赖接口。
 */
import {
  findOutputLanguage,
  findPublishMarket,
  findPublishPlacement,
  findPublishPlatform,
  OUTPUT_LANGUAGE_OPTIONS,
  PUBLISH_MARKETS,
  PUBLISH_PLACEMENTS,
  PUBLISH_PLATFORMS,
  PUBLISH_PROFILES_VERIFIED_AT,
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_DURATION_OPTIONS,
  VideoAspectRatio,
  type OutputLanguage,
  type PublishMarket,
  type PublishPlacement,
} from '@knowframe/shared'

export interface SelectOption<T> {
  value: T
  label: string
}

export interface SelectOptionGroup<T> {
  label: string
  title: string
  options: SelectOption<T>[]
}

export interface PublishTarget {
  placement: PublishPlacement
  market: PublishMarket
  outputLanguage: OutputLanguage
}

export interface PlacementTips {
  /** 推荐规格的提示，选择投放位置时会自动填入 */
  recommendation: string
  officialSpec: string
  tips: string[]
  verifiedAt: string
}

export const ASPECT_RATIO_LABELS: Record<VideoAspectRatio, string> = {
  [VideoAspectRatio.PORTRAIT]: '9:16 竖屏',
  [VideoAspectRatio.LANDSCAPE]: '16:9 横屏',
  [VideoAspectRatio.SQUARE]: '1:1 方形',
}

export const ASPECT_RATIO_OPTIONS: SelectOption<VideoAspectRatio>[] = Object.values(
  VideoAspectRatio,
).map(value => ({ value, label: ASPECT_RATIO_LABELS[value] }))

export const PLACEMENT_OPTION_GROUPS: SelectOptionGroup<PublishPlacement>[] = PUBLISH_PLATFORMS.map(
  platform => ({
    label: platform.label,
    title: platform.label,
    options: PUBLISH_PLACEMENTS.filter(item => item.platformId === platform.id).map(item => ({
      value: item.id,
      label: item.label,
    })),
  }),
)

export const MARKET_OPTIONS: SelectOption<PublishMarket>[] = PUBLISH_MARKETS.map(item => ({
  value: item.id,
  label: item.label,
}))

export const LANGUAGE_OPTIONS: SelectOption<OutputLanguage>[] = OUTPUT_LANGUAGE_OPTIONS.map(
  item => ({ value: item.id, label: item.label }),
)

/** 预置时长加上当前取值（如投放位置推荐了不在预置列表里的时长），限制在允许范围内并升序排列 */
export function buildDurationOptions(current?: number): SelectOption<number>[] {
  const values = new Set<number>(VIDEO_DURATION_OPTIONS)
  if (current !== undefined && Number.isInteger(current)) values.add(current)
  return [...values]
    .filter(sec => sec >= VIDEO_DURATION_MIN_SEC && sec <= VIDEO_DURATION_MAX_SEC)
    .sort((a, b) => a - b)
    .map(sec => ({ value: sec, label: `${sec} 秒` }))
}

export function getPlacementDefaults(
  placementId: string | undefined,
): { durationSec: number; aspectRatio: VideoAspectRatio } | undefined {
  const placement = placementId ? findPublishPlacement(placementId) : undefined
  return placement?.recommended
}

/** durationFromPreset 为 true 时时长按外贸预设建议填写，只有画幅取模块推荐 */
export function getPlacementTips(
  placementId: string | undefined,
  durationFromPreset = false,
): PlacementTips | undefined {
  const placement = placementId ? findPublishPlacement(placementId) : undefined
  if (!placement) return undefined
  const { durationSec, aspectRatio } = placement.recommended
  return {
    recommendation: durationFromPreset
      ? `已按该模块推荐填入画幅 ${aspectRatio}；该模块推荐 ${durationSec} 秒，时长已按外贸预设建议填写，可手动修改`
      : `已按该模块推荐填入 ${durationSec} 秒 · ${aspectRatio}，可手动修改`,
    officialSpec: placement.officialSpec,
    tips: [placement.habits.hook, placement.habits.safeZone, placement.habits.audio],
    verifiedAt: PUBLISH_PROFILES_VERIFIED_AT,
  }
}

/** 投放位置名称通常以平台名开头，和平台名并列展示时去掉重复前缀 */
export function placementShortLabel(platformLabel: string, placementLabel: string): string {
  if (!placementLabel.startsWith(platformLabel)) return placementLabel
  const trimmed = placementLabel
    .slice(platformLabel.length)
    .replace(/^[\s·/-]+/, '')
    .trim()
  return trimmed || placementLabel
}

export function formatPublishLabel(target: PublishTarget, withPlatform: boolean): string {
  const placement = findPublishPlacement(target.placement)
  const platform = placement ? findPublishPlatform(placement.platformId) : undefined
  const parts: string[] = []
  if (!placement) parts.push(target.placement)
  else if (withPlatform && platform) {
    parts.push(platform.label, placementShortLabel(platform.label, placement.label))
  } else parts.push(placement.label)
  parts.push(findPublishMarket(target.market)?.label ?? target.market)
  parts.push(findOutputLanguage(target.outputLanguage)?.label ?? target.outputLanguage)
  return parts.join(' · ')
}
