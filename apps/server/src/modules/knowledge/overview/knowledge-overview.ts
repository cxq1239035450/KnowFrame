/**
 * @file 知识库首页概览
 * @description 把知识库的统计数据组装为首页看板的概览（纯函数）：核心数字（知识条目、待审批候选）、待审批 / 双审分歧 / 评估失败事项、最近的审批结论动态、近 7 天入库趋势，以及待审批候选的双审一致性分布统计与首页助手上下文类型。
 */
import {
  AppSection,
  CandidateAuditVerdict,
  classifyCandidateAudit,
  type DashboardActivity,
  type DashboardCandidateAudit,
  type DashboardOverview,
  type DashboardTodo,
  DashboardTodoLevel,
  type DashboardTrendPoint,
  EMPTY_CANDIDATE_AUDIT,
  EMPTY_SCORECARD_AUDIT,
  type KnowledgeAssessment,
  KnowledgeCandidateDecision,
  type KnowledgeCandidateSource,
  type KnowledgeEntryKind,
  type Scorecard,
  type ScorecardVerdict,
} from '@knowframe/shared'
import { sumPoints } from '@utils/day-range.util'

export interface PendingCandidateAuditItem {
  id: string
  title: string
  source: KnowledgeCandidateSource
  kind: KnowledgeEntryKind
  assessment: KnowledgeAssessment | null
  scorecard: Scorecard | null
}

export interface KnowledgeOverviewStats {
  entryCount: number
  pendingCount: number
  assessingCount: number
  failedCount: number
  pendingCandidates?: readonly PendingCandidateAuditItem[]
  recentDecisions: readonly RecentKnowledgeDecision[]
  versionTrend: DashboardTrendPoint[]
}

export interface RecentKnowledgeDecision {
  id: string
  title: string
  decision: KnowledgeCandidateDecision | null
  decidedAt: Date | null
}

export interface AssistantPendingCandidateSnapshot {
  id: string
  title: string
  source: KnowledgeCandidateSource
  kind: KnowledgeEntryKind
  auditVerdict: CandidateAuditVerdict
  auditReasons: string[]
  botScore: number | null
  botVerdict: ScorecardVerdict | null
  agentScore: number | null
  agentRecommendation: KnowledgeAssessment['recommendation'] | null
}

export interface KnowledgeAssistantSnapshot {
  pendingCandidates: AssistantPendingCandidateSnapshot[]
}

function toActivity(candidate: RecentKnowledgeDecision): DashboardActivity | null {
  if (!candidate.decision || !candidate.decidedAt) return null
  const approved = candidate.decision === KnowledgeCandidateDecision.APPROVE
  return {
    id: `knowledge-decision-${candidate.id}`,
    section: approved ? AppSection.KNOWLEDGE : AppSection.KNOWLEDGE_APPROVALS,
    title: approved ? '入库审批通过' : '入库审批驳回',
    description: candidate.title,
    occurredAt: candidate.decidedAt.toISOString(),
  }
}

export function summarizePendingCandidates(
  pendingCount: number,
  items: readonly PendingCandidateAuditItem[] | undefined,
): DashboardCandidateAudit {
  if (!items || items.length === 0) {
    return {
      ...EMPTY_CANDIDATE_AUDIT,
      pendingTotal: pendingCount,
      normalReview: pendingCount,
    }
  }
  const summary: DashboardCandidateAudit = {
    ...EMPTY_CANDIDATE_AUDIT,
    pendingTotal: pendingCount,
  }
  for (const item of items) {
    const result = classifyCandidateAudit({
      assessment: item.assessment,
      scorecard: item.scorecard,
    })
    if (result.verdict === CandidateAuditVerdict.CONSENSUS_APPROVE) summary.consensusApprove += 1
    else if (result.verdict === CandidateAuditVerdict.CONSENSUS_REJECT) summary.consensusReject += 1
    else if (result.verdict === CandidateAuditVerdict.CONFLICT) summary.conflict += 1
    else summary.normalReview += 1
  }
  return summary
}

export function toAssistantPendingSnapshot(
  item: PendingCandidateAuditItem,
): AssistantPendingCandidateSnapshot {
  const audit = classifyCandidateAudit({
    assessment: item.assessment,
    scorecard: item.scorecard,
  })
  return {
    id: item.id,
    title: item.title,
    source: item.source,
    kind: item.kind,
    auditVerdict: audit.verdict,
    auditReasons: audit.reasons,
    botScore: item.scorecard?.score ?? null,
    botVerdict: item.scorecard?.verdict ?? null,
    agentScore: item.assessment?.score ?? null,
    agentRecommendation: item.assessment?.recommendation ?? null,
  }
}

export function toKnowledgeOverview(stats: KnowledgeOverviewStats): DashboardOverview {
  const candidateAudit = summarizePendingCandidates(stats.pendingCount, stats.pendingCandidates)
  const todos: DashboardTodo[] = []
  if (candidateAudit.conflict > 0) {
    todos.push({
      key: 'knowledge.conflictingCandidates',
      section: AppSection.KNOWLEDGE_APPROVALS,
      label: `${candidateAudit.conflict} 条入库候选存在 Bot 与评估分歧或评分异常`,
      count: candidateAudit.conflict,
      level: DashboardTodoLevel.WARNING,
    })
  }
  if (stats.pendingCount > 0) {
    todos.push({
      key: 'knowledge.pendingCandidates',
      section: AppSection.KNOWLEDGE_APPROVALS,
      label: `${stats.pendingCount} 条入库候选待审批`,
      count: stats.pendingCount,
      level: DashboardTodoLevel.WARNING,
    })
  }
  if (stats.failedCount > 0) {
    todos.push({
      key: 'knowledge.failedCandidates',
      section: AppSection.KNOWLEDGE_APPROVALS,
      label: `${stats.failedCount} 条入库候选 Agent 评估失败`,
      count: stats.failedCount,
      level: DashboardTodoLevel.ERROR,
    })
  }
  return {
    metrics: [
      {
        key: 'knowledge.entries',
        section: AppSection.KNOWLEDGE,
        label: '知识条目',
        value: stats.entryCount,
        hint: `近 7 天入库 ${sumPoints(stats.versionTrend)} 个版本`,
      },
      {
        key: 'knowledge.pendingCandidates',
        section: AppSection.KNOWLEDGE_APPROVALS,
        label: '待审批候选',
        value: stats.pendingCount,
        hint: stats.assessingCount > 0 ? `另有 ${stats.assessingCount} 条评估中` : null,
      },
    ],
    todos,
    activities: stats.recentDecisions.flatMap(item => toActivity(item) ?? []),
    trends: [
      {
        key: 'knowledge.versions',
        section: AppSection.KNOWLEDGE,
        label: '知识入库（新增版本）',
        points: stats.versionTrend,
      },
    ],
    // 候选上的评分表来自情报批次或视频分析，不在此处重复计入 scorecardAudit
    scorecardAudit: EMPTY_SCORECARD_AUDIT,
    candidateAudit,
  }
}
