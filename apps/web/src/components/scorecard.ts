/**
 * @file bot 评分表展示配置
 * @description 由 bot 校验状态与评分表推导展示用的状态、结论与严重程度颜色、分数文字和维度说明；纯函数，供各页面的评分表组件共用。
 */
import {
  type BotReview,
  BotReviewStatus,
  SCORECARD_DIMENSION_MAX_SCORE,
  SCORECARD_DIMENSIONS,
  SCORECARD_MAX_SCORE,
  SCORECARD_VERDICT_LABELS,
  type Scorecard,
  ScorecardIssueSeverity,
  type ScorecardSubject,
  ScorecardVerdict,
} from '@knowframe/shared'

export interface TagMeta {
  label: string
  color: string
}

export const VERDICT_META: Record<ScorecardVerdict, TagMeta> = {
  [ScorecardVerdict.PASS]: { label: SCORECARD_VERDICT_LABELS.pass, color: 'success' },
  [ScorecardVerdict.REVISE]: { label: SCORECARD_VERDICT_LABELS.revise, color: 'warning' },
  [ScorecardVerdict.FAIL]: { label: SCORECARD_VERDICT_LABELS.fail, color: 'error' },
}

export const SEVERITY_META: Record<ScorecardIssueSeverity, TagMeta> = {
  [ScorecardIssueSeverity.HIGH]: { label: '严重', color: 'red' },
  [ScorecardIssueSeverity.MEDIUM]: { label: '一般', color: 'orange' },
  [ScorecardIssueSeverity.LOW]: { label: '轻微', color: 'default' },
}

const SEVERITY_ORDER: Record<ScorecardIssueSeverity, number> = { high: 0, medium: 1, low: 2 }

/** 展示状态：waiting（排队或执行中）、failed、completed；completed 但缺少评分表时按 waiting 处理 */
export type BotReviewView = 'waiting' | 'failed' | 'completed'

export function getBotReviewView(review: BotReview): BotReviewView {
  if (review.running) return 'waiting'
  if (review.status === BotReviewStatus.FAILED) return 'failed'
  if (review.status === BotReviewStatus.COMPLETED && review.scorecard) return 'completed'
  return 'waiting'
}

/** 校验仍在进行（需要轮询）：执行中，或已排队等待执行 */
export function isBotReviewActive(review: BotReview): boolean {
  return (
    review.running ||
    review.status === BotReviewStatus.PENDING ||
    review.status === BotReviewStatus.RUNNING
  )
}

export function formatTotalScore(score: number): string {
  return `${score}/${SCORECARD_MAX_SCORE}`
}

export function formatDimensionScore(score: number): string {
  return `${score}/${SCORECARD_DIMENSION_MAX_SCORE}`
}

export function getDimensionPercent(score: number): number {
  return Math.round((score / SCORECARD_DIMENSION_MAX_SCORE) * 100)
}

/** 维度分数的进度条颜色：≥8 绿色，≥5 橙色，其余红色 */
export function getDimensionStatus(score: number): 'success' | 'normal' | 'exception' {
  if (score >= 8) return 'success'
  if (score >= 5) return 'normal'
  return 'exception'
}

export function getDimensionDescription(subject: ScorecardSubject, key: string): string | null {
  return SCORECARD_DIMENSIONS[subject].find(item => item.key === key)?.description ?? null
}

/** 问题按严重程度从高到低排列，同级保持原顺序 */
export function sortIssues(issues: Scorecard['issues']): Scorecard['issues'] {
  return [...issues].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
}

/** 列表行内的紧凑展示：结论 + 总分，或当前校验状态 */
export function describeReviewCompact(review: BotReview): TagMeta & { score: number | null } {
  const view = getBotReviewView(review)
  if (view === 'completed' && review.scorecard) {
    const { verdict, score } = review.scorecard
    return { ...VERDICT_META[verdict], score }
  }
  if (view === 'failed') return { label: '校验失败', color: 'error', score: null }
  if (review.running || review.status === BotReviewStatus.RUNNING) {
    return { label: '校验中', color: 'processing', score: null }
  }
  return { label: '待校验', color: 'default', score: null }
}

/** 把单独保存的评分表包装成已完成的校验状态，便于复用同一套展示组件 */
export function toCompletedReview(scorecard: Scorecard): BotReview {
  return {
    status: BotReviewStatus.COMPLETED,
    scorecard,
    error: null,
    running: false,
    updatedAt: scorecard.reviewedAt,
  }
}
