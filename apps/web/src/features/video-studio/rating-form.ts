/**
 * @file 评分表单取值与请求
 * @description 定义 5 维度评分表单的取值结构，在已有评分与表单取值之间转换（预置标签归入所属维度，其余为自定义标签），并构造提交评分请求；纯函数，便于单测。
 */
import {
  RATING_CRITERIA,
  RATING_DEFAULT_RATER_ID,
  RATING_MAX_TAG_LENGTH,
  RATING_MAX_TAGS,
  RATING_TAGS,
  type RatingCriterion,
  type RatingCriterionKey,
  type UpsertVideoRatingRequest,
  UpsertVideoRatingRequestSchema,
  type VideoRating,
} from '@knowframe/shared'
import type { BuildResult } from './build-result'

export const SCORE_HINTS = ['很差', '较差', '一般', '较好', '很好']

export interface RatingFormValues {
  scores: Partial<Record<RatingCriterionKey, number>>
  /** 各维度选中的预置标签 */
  tags: Partial<Record<RatingCriterionKey, string[]>>
  customTags: string[]
  comment: string
}

const PRESET_TAG_CRITERION = new Map<string, RatingCriterionKey>(
  RATING_CRITERIA.flatMap(criterion =>
    RATING_TAGS[criterion.key].map(tag => [tag, criterion.key] as const),
  ),
)

export function emptyRatingForm(): RatingFormValues {
  return { scores: {}, tags: {}, customTags: [], comment: '' }
}

/** setFieldsValue 是深合并，清空时必须显式写入每个维度的空值 */
export function clearedRatingForm(): RatingFormValues {
  return {
    scores: Object.fromEntries(RATING_CRITERIA.map(c => [c.key, undefined])),
    tags: Object.fromEntries(RATING_CRITERIA.map(c => [c.key, []])),
    customTags: [],
    comment: '',
  }
}

export function normalizeRaterId(value: string | null | undefined): string {
  return value?.trim() || RATING_DEFAULT_RATER_ID
}

export function ratingToFormValues(
  rating: Pick<VideoRating, 'scores' | 'tags' | 'comment'>,
): RatingFormValues {
  const tags: RatingFormValues['tags'] = {}
  const customTags: string[] = []
  rating.tags.forEach(tag => {
    const key = PRESET_TAG_CRITERION.get(tag)
    if (key) tags[key] = [...(tags[key] ?? []), tag]
    else customTags.push(tag)
  })
  return { scores: { ...rating.scores }, tags, customTags, comment: rating.comment ?? '' }
}

export function findMissingCriteria(scores: RatingFormValues['scores']): RatingCriterion[] {
  return RATING_CRITERIA.filter(criterion => !scores[criterion.key])
}

/** 预置标签按维度顺序在前，自定义标签在后，去重并去除空白 */
export function collectTags(values: Pick<RatingFormValues, 'tags' | 'customTags'>): string[] {
  const preset = RATING_CRITERIA.flatMap(criterion => values.tags[criterion.key] ?? [])
  const custom = values.customTags.map(tag => tag.trim()).filter(Boolean)
  return [...new Set([...preset, ...custom])]
}

export function buildRatingRequest(
  renderId: string,
  raterId: string,
  values: RatingFormValues,
): BuildResult<UpsertVideoRatingRequest> {
  const missing = findMissingCriteria(values.scores)
  if (missing.length > 0) {
    return { ok: false, error: `请先为以下维度打分：${missing.map(c => c.label).join('、')}` }
  }
  const tags = collectTags(values)
  const tooLong = tags.find(tag => tag.length > RATING_MAX_TAG_LENGTH)
  if (tooLong) return { ok: false, error: `标签“${tooLong}”超过 ${RATING_MAX_TAG_LENGTH} 个字` }
  if (tags.length > RATING_MAX_TAGS) return { ok: false, error: `标签最多 ${RATING_MAX_TAGS} 个` }
  const comment = values.comment.trim()
  const parsed = UpsertVideoRatingRequestSchema.safeParse({
    renderId,
    raterId: normalizeRaterId(raterId),
    scores: values.scores,
    tags,
    ...(comment ? { comment } : {}),
  })
  if (!parsed.success) return { ok: false, error: '评分内容不符合要求，请检查后重试' }
  return { ok: true, value: parsed.data }
}

export function describeRatingResult(created: boolean): string {
  return created ? '已保存新评分。' : '已覆盖该评分人之前的评分。'
}
