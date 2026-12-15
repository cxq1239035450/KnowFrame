/**
 * @file 审核与优化循环规则
 * @description 生成前“审核与优化”环节的纯函数：审核已用时的 m:ss 文案、超过阈值视为可能卡住，以及本环节唯一主按钮该是“重新审核”还是“生成镜头”（审核已过期、或未通过且仍有待处理建议时重新审核；通过或建议都已处理或忽略时生成镜头）。
 */

/** 审核超过 5 分钟仍未结束时提示可能卡住 */
export const REVIEW_STUCK_SECONDS = 300

export function formatElapsedClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(total / 60)
  return `${minutes}:${String(total % 60).padStart(2, '0')}`
}

export function isReviewStuck(seconds: number): boolean {
  return seconds >= REVIEW_STUCK_SECONDS
}

export type ReviewPrimaryAction = 'review' | 'generate'

export function reviewPrimaryAction(input: {
  current: boolean
  passed: boolean
  pending: number
}): ReviewPrimaryAction {
  if (!input.current) return 'review'
  return input.passed || input.pending === 0 ? 'generate' : 'review'
}
