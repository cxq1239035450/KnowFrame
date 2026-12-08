/**
 * @file 视频脚本自动修订策略
 * @description 纯函数：根据 bot 校验评分表与已自动修订次数，判断是否需要触发脚本自动重写，并把评分表的结论、总结与问题列表整理为不超过上限的 revisionNote 交给 Agent 针对性修改。
 */
import {
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardVerdict,
  VIDEO_MAX_REVISION_NOTE,
} from '@knowframe/shared'

export interface ScriptAutoRevisePolicy {
  enabled: boolean
  /** 低于该总分或结论非 pass 时触发自动修订 */
  minScore: number
  /** 最多自动修订轮数 */
  maxRounds: number
}

const SEVERITY_LABELS: Record<ScorecardIssueSeverity, string> = {
  [ScorecardIssueSeverity.HIGH]: '高',
  [ScorecardIssueSeverity.MEDIUM]: '中',
  [ScorecardIssueSeverity.LOW]: '低',
}

const VERDICT_LABELS: Record<ScorecardVerdict, string> = {
  [ScorecardVerdict.PASS]: '通过',
  [ScorecardVerdict.REVISE]: '需修改',
  [ScorecardVerdict.FAIL]: '不通过',
}

export function shouldAutoReviseScript(
  scorecard: Scorecard,
  autoRevisionCount: number,
  policy: ScriptAutoRevisePolicy,
): boolean {
  if (!policy.enabled || policy.maxRounds <= 0) return false
  if (autoRevisionCount >= policy.maxRounds) return false
  return scorecard.verdict !== ScorecardVerdict.PASS || scorecard.score < policy.minScore
}

/** 将 bot 评分表的结论、总结与问题列表整理为修订说明，超出长度上限时截断 */
export function buildAutoRevisionNote(scorecard: Scorecard): string {
  const lines: string[] = [
    `[bot 自动校验修订] 得分 ${scorecard.score}/100（${VERDICT_LABELS[scorecard.verdict]}），请针对以下问题修改脚本：`,
  ]
  const summary = scorecard.summary.trim()
  if (summary) lines.push(`总体评价：${summary}`)
  if (scorecard.issues.length > 0) {
    lines.push('待修复问题：')
    scorecard.issues.forEach((issue, index) => {
      const ref = issue.ref ? `（${issue.ref}）` : ''
      lines.push(
        `${index + 1}. [${SEVERITY_LABELS[issue.severity]}][${issue.type}]${ref} ${issue.description.trim()}`,
      )
    })
  }
  const text = lines.join('\n')
  return text.length > VIDEO_MAX_REVISION_NOTE
    ? `${text.slice(0, VIDEO_MAX_REVISION_NOTE - 1)}…`
    : text
}
