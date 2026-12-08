/**
 * @file 看板合并
 * @description 把各业务模块的概览合并为首页看板（纯函数）：核心数字与趋势按模块顺序拼接，待处理事项按紧急程度排序，最近动态按时间倒序截取，Bot 评分表健康度与入库双审一致性计数按模块累加。
 */
import {
  type DashboardCandidateAudit,
  type DashboardOverview,
  type DashboardScorecardAudit,
  DashboardTodoLevel,
  EMPTY_CANDIDATE_AUDIT,
  EMPTY_SCORECARD_AUDIT,
} from '@knowframe/shared'

const LEVEL_ORDER: Record<DashboardTodoLevel, number> = {
  [DashboardTodoLevel.ERROR]: 0,
  [DashboardTodoLevel.WARNING]: 1,
  [DashboardTodoLevel.INFO]: 2,
}

function sumScorecardAudits(parts: readonly DashboardOverview[]): DashboardScorecardAudit {
  const total: DashboardScorecardAudit = { ...EMPTY_SCORECARD_AUDIT }
  for (const part of parts) {
    const item = part.scorecardAudit ?? EMPTY_SCORECARD_AUDIT
    total.total += item.total
    total.pass += item.pass
    total.revise += item.revise
    total.fail += item.fail
    total.anomaly += item.anomaly
  }
  return total
}

function sumCandidateAudits(parts: readonly DashboardOverview[]): DashboardCandidateAudit {
  const total: DashboardCandidateAudit = { ...EMPTY_CANDIDATE_AUDIT }
  for (const part of parts) {
    const item = part.candidateAudit ?? EMPTY_CANDIDATE_AUDIT
    total.pendingTotal += item.pendingTotal
    total.consensusApprove += item.consensusApprove
    total.consensusReject += item.consensusReject
    total.conflict += item.conflict
    total.normalReview += item.normalReview
  }
  return total
}

export function mergeOverviews(
  parts: readonly DashboardOverview[],
  activityLimit: number,
): DashboardOverview {
  return {
    metrics: parts.flatMap(part => part.metrics),
    todos: parts
      .flatMap(part => part.todos)
      .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]),
    activities: parts
      .flatMap(part => part.activities)
      .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
      .slice(0, activityLimit),
    trends: parts.flatMap(part => part.trends),
    scorecardAudit: sumScorecardAudits(parts),
    candidateAudit: sumCandidateAudits(parts),
  }
}
