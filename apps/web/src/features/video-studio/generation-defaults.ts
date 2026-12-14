/**
 * @file 脚本表单自动推荐规则
 * @description 预设、平台和行业只更新用户未手动指定的字段。恢复推荐值不清空文案、图片、行业或受众描述。
 */
import type { IntelTopic } from '@knowframe/shared'
import {
  type GenerationFormValues,
  getPlacementChangeDefaults,
  getTopicDefaults,
  INITIAL_GENERATION_VALUES,
} from './generation-form'
import { getTradePresetDefaults, getTradeSelectionPatch } from './trade-preset-form'

export const RECOMMENDED_FIELDS = [
  'market',
  'outputLanguage',
  'durationSec',
  'aspectRatio',
  'visualStyle',
  'primaryFormat',
  'pace',
  'tone',
  'cameraMotion',
  'ctaId',
] as const satisfies readonly (keyof GenerationFormValues)[]
export type RecommendedField = (typeof RECOMMENDED_FIELDS)[number]

type Industry = Pick<IntelTopic, 'language' | 'market'>

export function getRecommendedValues(
  values: GenerationFormValues,
  topic?: Industry,
): Partial<GenerationFormValues> {
  return {
    market: INITIAL_GENERATION_VALUES.market,
    outputLanguage: INITIAL_GENERATION_VALUES.outputLanguage,
    ...(topic && getTopicDefaults(topic)),
    ...getPlacementChangeDefaults(values.mode, values.placement),
    ...(values.mode === 'trade' && values.presetId
      ? getTradePresetDefaults(values.presetId)
      : { visualStyle: '' }),
  }
}

export function getGenerationChange(
  changed: Partial<GenerationFormValues>,
  values: GenerationFormValues,
  manual: readonly RecommendedField[],
  topic?: Industry,
): { patch: Partial<GenerationFormValues>; manual: RecommendedField[] } {
  const keep = RECOMMENDED_FIELDS.filter(key => manual.includes(key) || key in changed)
  const patch: Partial<GenerationFormValues> = {}
  if ('topicId' in changed) {
    Object.assign(
      patch,
      topic
        ? getTopicDefaults(topic)
        : {
            market: INITIAL_GENERATION_VALUES.market,
            outputLanguage: INITIAL_GENERATION_VALUES.outputLanguage,
          },
    )
  }
  if (changed.mode || changed.placement) {
    Object.assign(patch, getPlacementChangeDefaults(values.mode, values.placement))
  }
  if (changed.mode === 'free') patch.visualStyle = ''
  if (changed.mode === 'trade' && values.presetId) {
    Object.assign(patch, getTradePresetDefaults(values.presetId))
  }
  if (changed.contentDirection || changed.presetId) {
    Object.assign(patch, getTradeSelectionPatch(changed, values))
  }
  for (const key of keep) delete patch[key]
  return { patch, manual: keep }
}
