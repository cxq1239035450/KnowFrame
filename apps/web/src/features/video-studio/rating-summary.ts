/**
 * @file 评分汇总展示
 * @description 把汇总筛选条件转换为查询参数，并格式化汇总结果（均分、最强/最弱项、分数分布、统计范围）；纯函数，便于单测。
 */
import type { VideoRatingSummary } from '@knowframe/shared'

export interface SummaryFilters {
  renderId?: string
  /** ISO 8601 */
  since?: string
  until?: string
  limit?: number
}

export interface DistributionBar {
  score: number
  count: number
  /** 占该维度评分次数的百分比 */
  percent: number
}

type Criterion = VideoRatingSummary['criteria'][number]
type Highlight = VideoRatingSummary['strongest']

const SCORES = ['5', '4', '3', '2', '1'] as const

export function buildSummaryQuery(filters: SummaryFilters): Record<string, string | number> {
  const query: Record<string, string | number> = {}
  if (filters.renderId) query.renderId = filters.renderId
  if (filters.since) query.since = filters.since
  if (filters.until) query.until = filters.until
  if (filters.limit !== undefined) query.limit = filters.limit
  return query
}

export function formatAverage(average: number | null): string {
  return average === null ? '—' : String(Math.round(average * 100) / 100)
}

export function formatHighlight(highlight: Highlight): string {
  return highlight ? `${highlight.label} ${formatAverage(highlight.average)}` : '—'
}

/** 高分在前，和评分时的星级顺序一致 */
export function buildDistribution(distribution: Criterion['distribution']): DistributionBar[] {
  const counts = SCORES.map(score => distribution[score] ?? 0)
  const total = counts.reduce((sum, count) => sum + count, 0)
  return SCORES.map((score, index) => {
    const count = counts[index] ?? 0
    return { score: Number(score), count, percent: total ? Math.round((count / total) * 100) : 0 }
  })
}

export function summaryScopeLabel(summary: Pick<VideoRatingSummary, 'render'>): string {
  if (!summary.render) return '全部视频'
  return summary.render.title || summary.render.topic || '未命名视频'
}
