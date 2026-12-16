/**
 * @file 生成镜头的审核关卡
 * @description 提交付费生成前判断是否需要用户确认跳过生成前审核：尚未审核、审核已过期（列出过期原因）或结论不是通过时整理出确认弹窗需要的结论、分数与最严重的几条问题，用户确认后请求才带 skipReview；同时识别服务端以未审核 / 审核未通过拒绝的错误，作为页面数据滞后时的兜底。纯函数，不含展示。
 */
import {
  BotReviewStatus,
  ErrorCode,
  SCORECARD_VERDICT_LABELS,
  ScorecardVerdict,
  type VideoGeneration,
} from '@knowframe/shared'
import { sortIssues } from '@/components/scorecard'
import { ApiError } from '@/lib/request'
import { reviewStaleReasons } from './production-review'

/** 确认弹窗只列最严重的几条，完整建议在审核页查看 */
export const REVIEW_GATE_PREVIEW = 3

/** 需要用户确认的原因：尚未审核、审核已过期、审核结论不是通过 */
export type ReviewGateKind = 'missing' | 'stale' | 'verdict'

export interface ReviewGatePrompt {
  kind: ReviewGateKind
  /** 已有审核时的结论文案；尚未审核时为空 */
  verdict: string | null
  score: number | null
  /** 审核已过期时是过期原因，否则是最严重的几条问题 */
  issues: string[]
  /** 未列出的条数 */
  more: number
}

type GateInput = Pick<
  VideoGeneration,
  'scriptReview' | 'productionReviewCurrent' | 'productionReviewStaleReasons'
>

function preview(items: string[]): Pick<ReviewGatePrompt, 'issues' | 'more'> {
  return {
    issues: items.slice(0, REVIEW_GATE_PREVIEW),
    more: Math.max(0, items.length - REVIEW_GATE_PREVIEW),
  }
}

export function reviewGatePrompt(
  generation: GateInput,
  unsaved = false,
): ReviewGatePrompt | undefined {
  const review = generation.scriptReview
  const card = review.status === BotReviewStatus.COMPLETED ? review.scorecard : null
  if (!card) return { kind: 'missing', verdict: null, score: null, issues: [], more: 0 }
  const stale = reviewStaleReasons(generation, unsaved)
  const verdict = SCORECARD_VERDICT_LABELS[card.verdict]
  if (stale.length) return { kind: 'stale', verdict, score: card.score, ...preview(stale) }
  if (card.verdict === ScorecardVerdict.PASS) return undefined
  const issues = sortIssues(card.issues).map(issue => {
    const where = [issue.type, issue.ref?.trim()].filter(Boolean).join(' · ')
    return `${where}：${issue.description.trim()}`
  })
  if (!issues.length && card.summary.trim()) issues.push(card.summary.trim())
  return { kind: 'verdict', verdict, score: card.score, ...preview(issues) }
}

export function isReviewNotPassedError(error: unknown): boolean {
  return error instanceof ApiError && error.errorCode === ErrorCode.PRODUCTION_REVIEW_NOT_PASSED
}
