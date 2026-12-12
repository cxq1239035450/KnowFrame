/**
 * @file 生成表单取值与提交数据
 * @description 构造两种创作模式的脚本请求，按行业和投放位置预填市场、语言及规格。
 */
import {
  DEFAULT_OUTPUT_LANGUAGE,
  DEFAULT_PUBLISH_MARKET,
  DEFAULT_PUBLISH_PLACEMENT,
  type OutputLanguage,
  type PublishMarket,
  type PublishPlacement,
  resolveVideoTradeOptions,
  VIDEO_DEFAULT_ASPECT_RATIO,
  VideoContentDirection,
  type VideoAspectRatio,
  type VideoCameraMotion,
  type VideoInquiryCtaId,
  type VideoPace,
  type VideoPrimaryFormat,
  type VideoTone,
  VideoTradePresetId,
} from '@knowframe/shared'
import { getPlacementDefaults } from './publish-options'
import { type GenerationMode, getTradePresetDefaults } from './trade-preset-form'

/** 选择行业后预填该行业采集配置的市场与语言（语言不限时不改动），让画像与爆款规律尽量精确匹配 */
export function getTopicDefaults(topic: {
  market: PublishMarket
  language: OutputLanguage | null
}): Partial<Pick<GenerationFormValues, 'market' | 'outputLanguage'>> {
  return topic.language
    ? { market: topic.market, outputLanguage: topic.language }
    : { market: topic.market }
}

/**
 * 选择投放位置后预填的规格：自由创作模式取推荐时长与画幅；外贸预设模式时长由预设建议，只预填画幅
 */
export function getPlacementChangeDefaults(
  mode: GenerationMode,
  placement: PublishPlacement,
): Partial<Pick<GenerationFormValues, 'durationSec' | 'aspectRatio'>> | undefined {
  const defaults = getPlacementDefaults(placement)
  if (!defaults || mode === 'free') return defaults
  return { aspectRatio: defaults.aspectRatio }
}

export interface GenerationFormValues {
  /** 创建方式，只用于前端切换表单，不发送给服务端 */
  mode: GenerationMode
  /** 行业采集配置 id；选择后优先参考该行业已审批的画像与爆款规律 */
  topicId?: string
  /** 固定为当前工作空间的企业画像 id */
  enterpriseProfileId?: string
  placement: PublishPlacement
  market: PublishMarket
  outputLanguage: OutputLanguage
  /** 内容风格与画面风格：预设名称或手动填写；不填时不指定 */
  contentStyle?: string
  visualStyle?: string
  inputText?: string
  durationSec: number
  aspectRatio: VideoAspectRatio
  /** 以下为外贸预设模式的字段；未挂载的字段提交时缺失，按预设默认值补全 */
  contentDirection?: VideoContentDirection
  presetId?: VideoTradePresetId
  primaryFormat?: VideoPrimaryFormat
  pace?: VideoPace
  tone?: VideoTone
  cameraMotion?: VideoCameraMotion
  ctaId?: VideoInquiryCtaId
  targetBuyer?: string
  coreMessage?: string
}

export interface ImageAttachment {
  blob: Blob
  name: string
}

const DEFAULT_SPEC = getPlacementDefaults(DEFAULT_PUBLISH_PLACEMENT)
const DEFAULT_PRESET_ID = VideoTradePresetId.PRODUCT_OVERVIEW

export const INITIAL_GENERATION_VALUES: GenerationFormValues = {
  mode: 'trade',
  placement: DEFAULT_PUBLISH_PLACEMENT,
  market: DEFAULT_PUBLISH_MARKET,
  outputLanguage: DEFAULT_OUTPUT_LANGUAGE,
  inputText: '',
  aspectRatio: DEFAULT_SPEC?.aspectRatio ?? VIDEO_DEFAULT_ASPECT_RATIO,
  contentDirection: VideoContentDirection.PRODUCT,
  presetId: DEFAULT_PRESET_ID,
  ...getTradePresetDefaults(DEFAULT_PRESET_ID),
}

function appendTradeFields(form: FormData, values: GenerationFormValues): void {
  if (!values.presetId) return
  const trade = resolveVideoTradeOptions({
    presetId: values.presetId,
    contentDirection: values.contentDirection,
    primaryFormat: values.primaryFormat,
    pace: values.pace,
    tone: values.tone,
    cameraMotion: values.cameraMotion,
    ctaId: values.ctaId,
    targetBuyer: values.targetBuyer,
    coreMessage: values.coreMessage,
  })
  form.append('presetId', trade.presetId)
  form.append('contentDirection', trade.contentDirection)
  form.append('primaryFormat', trade.primaryFormat)
  form.append('pace', trade.pace)
  form.append('tone', trade.tone)
  form.append('cameraMotion', trade.cameraMotion)
  form.append('ctaId', trade.ctaId)
  if (trade.targetBuyer) form.append('targetBuyer', trade.targetBuyer)
  if (trade.coreMessage) form.append('coreMessage', trade.coreMessage)
}

export function buildGenerationFormData(
  values: GenerationFormValues,
  image: ImageAttachment | undefined,
): FormData {
  const form = new FormData()
  const isTrade = values.mode === 'trade'
  const inputText = values.inputText?.trim()
  if (inputText) form.append('inputText', inputText)
  const contentStyle = values.contentStyle?.trim()
  if (contentStyle && !isTrade) form.append('contentStyle', contentStyle)
  const visualStyle = values.visualStyle?.trim()
  if (visualStyle) form.append('visualStyle', visualStyle)
  form.append('durationSec', String(values.durationSec))
  form.append('aspectRatio', values.aspectRatio)
  form.append('placement', values.placement)
  form.append('market', values.market)
  form.append('outputLanguage', values.outputLanguage)
  if (values.topicId) form.append('topicId', values.topicId)
  if (values.enterpriseProfileId) form.append('enterpriseProfileId', values.enterpriseProfileId)
  if (isTrade) appendTradeFields(form, values)
  if (image) form.append('image', image.blob, image.name)
  return form
}
