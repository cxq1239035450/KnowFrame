/**
 * @file 外贸预设表单规则
 * @description 新建生成任务的模式与创作模板对应关系（自由创作在前、为默认；外贸产品），以及“外贸产品”模式的纯函数：按内容方向列出快捷卡片与全部预设、切换方向时挑选允许的预设、选择预设时预填的默认选项（呈现形式、节奏、语气、运镜、询盘动作、画面风格与建议时长），以及任务详情中外贸预设的摘要文字；默认值规则与服务端共用 shared 中的 resolveVideoTradeOptions。
 */
import {
  findVideoInquiryCta,
  findVideoTradePreset,
  getVideoContentTemplate,
  resolveVideoTradeOptions,
  suggestVideoTradeDuration,
  VIDEO_CONTENT_DIRECTIONS,
  VIDEO_TRADE_PRESETS,
  type VideoCameraMotion,
  type VideoContentDirection,
  VideoContentTemplate,
  type VideoInquiryCtaId,
  type VideoPace,
  type VideoPrimaryFormat,
  type VideoTone,
  type VideoTradeOptions,
  type VideoTradePreset,
  type VideoTradePresetId,
} from '@knowframe/shared'

export type GenerationMode = 'trade' | 'free'

/** 表单模式对应的创作模板，名称取自 shared 的模板描述 */
export const GENERATION_MODE_TEMPLATE: Record<GenerationMode, VideoContentTemplate> = {
  free: VideoContentTemplate.FREE,
  trade: VideoContentTemplate.TRADE_PRODUCT,
}

export const GENERATION_MODE_OPTIONS: { value: GenerationMode; label: string }[] = (
  ['free', 'trade'] as const
).map(value => ({ value, label: getVideoContentTemplate(GENERATION_MODE_TEMPLATE[value]).label }))

/** 选择预设后预填到表单的字段 */
export interface TradePresetDefaults {
  primaryFormat: VideoPrimaryFormat
  pace: VideoPace
  tone: VideoTone
  cameraMotion: VideoCameraMotion
  ctaId: VideoInquiryCtaId
  visualStyle: string
  durationSec: number
}

/** 外贸预设模式下由方向或预设变化引起联动的表单字段 */
export interface TradeSelection {
  contentDirection?: VideoContentDirection
  presetId?: VideoTradePresetId
}

/** 该方向可用的预设；跨方向的组合预设排在本方向原生预设之后，切换方向时优先落到原生预设 */
export function getDirectionPresets(direction: VideoContentDirection): VideoTradePreset[] {
  const allowed = VIDEO_TRADE_PRESETS.filter(preset => preset.directions.includes(direction))
  return [
    ...allowed.filter(preset => preset.directions[0] === direction),
    ...allowed.filter(preset => preset.directions[0] !== direction),
  ]
}

export function getQuickPresets(direction: VideoContentDirection): VideoTradePreset[] {
  return getDirectionPresets(direction).filter(preset => preset.quick)
}

/** 当前预设属于该方向时保留，否则取该方向的第一张快捷卡片 */
export function resolvePresetForDirection(
  direction: VideoContentDirection,
  presetId: VideoTradePresetId | undefined,
): VideoTradePresetId | undefined {
  const allowed = getDirectionPresets(direction)
  if (presetId && allowed.some(preset => preset.id === presetId)) return presetId
  return (getQuickPresets(direction)[0] ?? allowed[0])?.id
}

export function getTradePresetDefaults(presetId: VideoTradePresetId): TradePresetDefaults {
  const options = resolveVideoTradeOptions({ presetId })
  const preset = findVideoTradePreset(presetId)
  return {
    primaryFormat: options.primaryFormat,
    pace: options.pace,
    tone: options.tone,
    cameraMotion: options.cameraMotion,
    ctaId: options.ctaId,
    visualStyle: preset?.defaultVisualStyle ?? '',
    durationSec: suggestVideoTradeDuration(presetId),
  }
}

/**
 * 表单方向或预设变化后需要同步写入的字段；用户手动改过的选项只在预设变化时被预设默认值覆盖。
 * 无需联动时返回空对象。
 */
export function getTradeSelectionPatch(
  changed: TradeSelection,
  current: TradeSelection,
): Partial<TradeSelection & TradePresetDefaults> {
  if (changed.presetId) return getTradePresetDefaults(changed.presetId)
  if (!changed.contentDirection) return {}
  const next = resolvePresetForDirection(changed.contentDirection, current.presetId)
  if (!next || next === current.presetId) return {}
  return { presetId: next, ...getTradePresetDefaults(next) }
}

/** 任务详情中的外贸预设摘要：预设 · 方向 · 询盘动作 */
export function formatTradeSummary(trade: VideoTradeOptions): string {
  const preset = findVideoTradePreset(trade.presetId)?.label ?? trade.presetId
  const direction =
    VIDEO_CONTENT_DIRECTIONS.find(item => item.id === trade.contentDirection)?.label ??
    trade.contentDirection
  const cta = findVideoInquiryCta(trade.ctaId)?.label ?? trade.ctaId
  return `${preset} · ${direction} · ${cta}`
}
