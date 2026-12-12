/**
 * @file 外贸视频预设 schema
 * @description 定义生成任务保存的外贸预设配置（内容方向、预设、呈现形式、节奏、语气、运镜强度、目标采购商、本条核心信息、询盘动作），以及把用户填写的部分选项按预设默认值补全的纯函数和按预设建议时长挑选时长选项的纯函数；前端预填与后端落库使用同一套规则。
 */
import { z } from 'zod'
import { VIDEO_DURATION_OPTIONS } from '../constants/video-studio.constants'
import {
  findVideoTradePreset,
  VIDEO_MAX_CORE_MESSAGE,
  VIDEO_MAX_TARGET_BUYER,
  type VideoTradePreset,
} from '../constants/video-trade.constants'
import {
  VideoCameraMotion,
  VideoContentDirection,
  VideoInquiryCtaId,
  VideoPace,
  VideoPrimaryFormat,
  VideoTone,
  VideoTradePresetId,
} from '../enums/video-trade.enum'

/** 生成任务保存的外贸预设配置；自由创作的任务为 null */
export const VideoTradeOptionsSchema = z.object({
  contentDirection: z.enum(VideoContentDirection),
  presetId: z.enum(VideoTradePresetId),
  primaryFormat: z.enum(VideoPrimaryFormat),
  pace: z.enum(VideoPace),
  tone: z.enum(VideoTone),
  cameraMotion: z.enum(VideoCameraMotion),
  /** 目标采购商类型；为空时由企业画像的目标客户推断 */
  targetBuyer: z.string().max(VIDEO_MAX_TARGET_BUYER).nullable(),
  /** 本条视频要表达的一个核心信息 */
  coreMessage: z.string().max(VIDEO_MAX_CORE_MESSAGE).nullable(),
  ctaId: z.enum(VideoInquiryCtaId),
})
export type VideoTradeOptions = z.infer<typeof VideoTradeOptionsSchema>

export type VideoTradeOptionsInput = Pick<VideoTradeOptions, 'presetId'> &
  Partial<Omit<VideoTradeOptions, 'presetId'>>

function requirePreset(id: VideoTradePresetId): VideoTradePreset {
  const preset = findVideoTradePreset(id)
  if (!preset) throw new Error(`不支持的外贸预设：${id}`)
  return preset
}

/** 纪实类内容默认稳定运镜，其余默认适度 */
function defaultCameraMotion(format: VideoPrimaryFormat): VideoCameraMotion {
  return format === VideoPrimaryFormat.BRAND_DOCUMENTARY ||
    format === VideoPrimaryFormat.TALKING_HEAD
    ? VideoCameraMotion.STABLE
    : VideoCameraMotion.MODERATE
}

/** 用预设默认值补全未填写的选项；内容方向必须是预设允许的方向，否则取预设的默认方向 */
export function resolveVideoTradeOptions(input: VideoTradeOptionsInput): VideoTradeOptions {
  const preset = requirePreset(input.presetId)
  const primaryFormat = input.primaryFormat ?? preset.defaultFormat
  const [defaultDirection] = preset.directions
  const contentDirection =
    input.contentDirection && preset.directions.includes(input.contentDirection)
      ? input.contentDirection
      : (defaultDirection ?? VideoContentDirection.PRODUCT)
  return {
    contentDirection,
    presetId: preset.id,
    primaryFormat,
    pace: input.pace ?? VideoPace.MODERATE,
    tone: input.tone ?? VideoTone.PROFESSIONAL,
    cameraMotion: input.cameraMotion ?? defaultCameraMotion(primaryFormat),
    targetBuyer: input.targetBuyer?.trim() || null,
    coreMessage: input.coreMessage?.trim() || null,
    ctaId: input.ctaId ?? preset.defaultCtaId,
  }
}

/** 预设建议时长区间内最短的时长选项，控制生成成本；区间内没有选项时取区间下限 */
export function suggestVideoTradeDuration(presetId: VideoTradePresetId): number {
  const [min, max] = requirePreset(presetId).durationRange
  return VIDEO_DURATION_OPTIONS.find(sec => sec >= min && sec <= max) ?? min
}
