/**
 * @file 评分表单取值与请求测试
 * @description 覆盖已有评分回填、缺项校验、标签合并与提交请求构造。
 */
import { RATING_DEFAULT_RATER_ID, RATING_MAX_TAGS } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildRatingRequest,
  clearedRatingForm,
  collectTags,
  describeRatingResult,
  emptyRatingForm,
  normalizeRaterId,
  ratingToFormValues,
  type RatingFormValues,
} from './rating-form'

const RENDER_ID = '00000000-0000-4000-8000-000000000001'
const FULL_SCORES = { hook: 4, script: 3, visual: 5, audio: 2, pacing: 4 }

const filled = (patch: Partial<RatingFormValues> = {}): RatingFormValues => ({
  ...emptyRatingForm(),
  scores: FULL_SCORES,
  ...patch,
})

describe('ratingToFormValues', () => {
  it('预置标签归入所属维度，其余为自定义标签', () => {
    const values = ratingToFormValues({
      scores: FULL_SCORES,
      tags: ['开头太慢', '配音机械', '适合投放'],
      comment: null,
    })
    expect(values.tags).toEqual({ hook: ['开头太慢'], audio: ['配音机械'] })
    expect(values.customTags).toEqual(['适合投放'])
    expect(values.comment).toBe('')
  })
})

describe('collectTags', () => {
  it('去重并去除空白', () => {
    expect(
      collectTags({ tags: { hook: ['开头太慢'] }, customTags: [' 开头太慢 ', 'x', ' '] }),
    ).toEqual(['开头太慢', 'x'])
  })
})

describe('buildRatingRequest', () => {
  it('缺少维度评分时提示缺哪些', () => {
    const result = buildRatingRequest(RENDER_ID, 'a', { ...emptyRatingForm(), scores: { hook: 3 } })
    expect(result).toEqual({
      ok: false,
      error: '请先为以下维度打分：内容与脚本、画面与字幕、配音与声音、节奏与时长',
    })
  })

  it('构造请求：评语为空不发送，评分人为空时使用默认值', () => {
    const result = buildRatingRequest(RENDER_ID, ' ', filled({ comment: '  ', customTags: ['好'] }))
    expect(result).toEqual({
      ok: true,
      value: {
        renderId: RENDER_ID,
        raterId: RATING_DEFAULT_RATER_ID,
        scores: FULL_SCORES,
        tags: ['好'],
      },
    })
  })

  it('保留去除空白后的评语', () => {
    const result = buildRatingRequest(RENDER_ID, 'u1', filled({ comment: ' 不错 ' }))
    expect(result.ok && result.value.comment).toBe('不错')
  })

  it('标签过多或过长时报错', () => {
    const many = Array.from({ length: RATING_MAX_TAGS + 1 }, (_, i) => `t${i}`)
    expect(buildRatingRequest(RENDER_ID, 'u', filled({ customTags: many })).ok).toBe(false)
    expect(buildRatingRequest(RENDER_ID, 'u', filled({ customTags: ['x'.repeat(40)] })).ok).toBe(
      false,
    )
  })

  it('非法 renderId 被拒绝', () => {
    expect(buildRatingRequest('bad', 'u', filled()).ok).toBe(false)
  })
})

describe('clearedRatingForm', () => {
  it('显式清空每个维度的评分与标签', () => {
    const values = clearedRatingForm()
    expect(Object.keys(values.scores)).toHaveLength(5)
    expect(Object.values(values.scores).every(score => score === undefined)).toBe(true)
    expect(Object.values(values.tags).every(tags => tags?.length === 0)).toBe(true)
  })
})

describe('misc', () => {
  it('评分人与结果提示', () => {
    expect(normalizeRaterId(' alice ')).toBe('alice')
    expect(normalizeRaterId(null)).toBe(RATING_DEFAULT_RATER_ID)
    expect(describeRatingResult(true)).toBe('已保存新评分。')
    expect(describeRatingResult(false)).toBe('已覆盖该评分人之前的评分。')
  })
})
