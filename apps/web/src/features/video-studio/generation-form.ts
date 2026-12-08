/**
 * @file 生成表单取值与提交数据
 * @description 定义“素材”表单的字段与初始值（初始规格取默认投放位置的推荐值，行业可选），把表单取值与参考图片转换为 multipart 表单数据，以及选择行业时可预填的市场与语言。
 */
import {
  DEFAULT_OUTPUT_LANGUAGE,
  DEFAULT_PUBLISH_MARKET,
  DEFAULT_PUBLISH_PLACEMENT,
  type OutputLanguage,
  type PublishMarket,
  type PublishPlacement,
  VIDEO_DEFAULT_ASPECT_RATIO,
  VIDEO_DEFAULT_DURATION_SEC,
  type VideoAspectRatio,
} from '@knowframe/shared'
import { getPlacementDefaults } from './publish-options'

/** 选择行业后预填该行业采集配置的市场与语言（语言不限时不改动），让画像与爆款规律尽量精确匹配 */
export function getTopicDefaults(topic: {
  market: PublishMarket
  language: OutputLanguage | null
}): Partial<Pick<GenerationFormValues, 'market' | 'outputLanguage'>> {
  return topic.language
    ? { market: topic.market, outputLanguage: topic.language }
    : { market: topic.market }
}

export interface GenerationFormValues {
  /** 行业采集配置 id；选择后优先参考该行业已审批的画像与爆款规律 */
  topicId?: string
  placement: PublishPlacement
  market: PublishMarket
  outputLanguage: OutputLanguage
  inputText?: string
  durationSec: number
  aspectRatio: VideoAspectRatio
}

export interface ImageAttachment {
  blob: Blob
  name: string
}

const DEFAULT_SPEC = getPlacementDefaults(DEFAULT_PUBLISH_PLACEMENT)

export const INITIAL_GENERATION_VALUES: GenerationFormValues = {
  placement: DEFAULT_PUBLISH_PLACEMENT,
  market: DEFAULT_PUBLISH_MARKET,
  outputLanguage: DEFAULT_OUTPUT_LANGUAGE,
  inputText: '',
  durationSec: DEFAULT_SPEC?.durationSec ?? VIDEO_DEFAULT_DURATION_SEC,
  aspectRatio: DEFAULT_SPEC?.aspectRatio ?? VIDEO_DEFAULT_ASPECT_RATIO,
}

export function buildGenerationFormData(
  values: GenerationFormValues,
  image: ImageAttachment | undefined,
): FormData {
  const form = new FormData()
  const inputText = values.inputText?.trim()
  if (inputText) form.append('inputText', inputText)
  form.append('durationSec', String(values.durationSec))
  form.append('aspectRatio', values.aspectRatio)
  form.append('placement', values.placement)
  form.append('market', values.market)
  form.append('outputLanguage', values.outputLanguage)
  if (values.topicId) form.append('topicId', values.topicId)
  if (image) form.append('image', image.blob, image.name)
  return form
}
