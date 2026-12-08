/**
 * @file 评分汇总
 * @description 纯函数：把一组评分汇总为各维度的评分次数、均分与 1–5 分分布，最强与最弱维度，高频标签和近期评语；结果符合共享 VideoRatingSummarySchema（不含成片信息）。
 */
import {
  RATING_CRITERIA,
  RATING_MAX_SCORE,
  RATING_MIN_SCORE,
  type VideoRatingScores,
  type VideoRatingSummary,
} from '@knowframe/shared'

const TOP_TAGS_LIMIT = 10
const RECENT_COMMENTS_LIMIT = 5

type ScoreKey = keyof VideoRatingSummary['criteria'][number]['distribution']
type Highlight = NonNullable<VideoRatingSummary['weakest']>

export interface RatingForSummary {
  scores: VideoRatingScores
  tags: string[]
  comment: string | null
  createdAt: Date
}

const isScore = (value: number): boolean =>
  Number.isInteger(value) && value >= RATING_MIN_SCORE && value <= RATING_MAX_SCORE

const emptyDistribution = (): Record<ScoreKey, number> => ({
  '1': 0,
  '2': 0,
  '3': 0,
  '4': 0,
  '5': 0,
})

export function summarizeRatings(ratings: RatingForSummary[]): Omit<VideoRatingSummary, 'render'> {
  const tagCounts = new Map<string, number>()
  const criteria = RATING_CRITERIA.map(criterion => {
    const distribution = emptyDistribution()
    let count = 0
    let sum = 0
    for (const rating of ratings) {
      const value = rating.scores[criterion.key]
      if (!isScore(value)) continue
      count += 1
      sum += value
      distribution[String(value) as ScoreKey] += 1
    }
    const average = count === 0 ? null : Math.round((sum / count) * 100) / 100
    return { key: criterion.key, label: criterion.label, count, average, distribution }
  })

  for (const rating of ratings) {
    for (const raw of rating.tags) {
      const tag = raw.trim()
      if (tag) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
  }

  let weakest: Highlight | null = null
  let strongest: Highlight | null = null
  for (const item of criteria) {
    if (item.average === null) continue
    const highlight: Highlight = { key: item.key, label: item.label, average: item.average }
    if (!weakest || item.average < weakest.average) weakest = highlight
    if (!strongest || item.average > strongest.average) strongest = highlight
  }

  const topTags = [...tagCounts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-Hans-CN'))
    .slice(0, TOP_TAGS_LIMIT)

  const recentComments = ratings
    .flatMap(rating => {
      const comment = rating.comment?.trim()
      return comment ? [{ comment, createdAt: rating.createdAt }] : []
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, RECENT_COMMENTS_LIMIT)
    .map(item => ({ comment: item.comment, createdAt: item.createdAt.toISOString() }))

  return { count: ratings.length, criteria, weakest, strongest, topTags, recentComments }
}
