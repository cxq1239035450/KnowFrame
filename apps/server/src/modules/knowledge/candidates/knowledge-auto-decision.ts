/**
 * @file 入库候选自动审批策略
 * @description 纯函数：根据 Agent 入库评估分与 bot 校验评分表分，判断候选是否满足“双分均大于阈值”的自动入库条件；缺少任一分数、未开启自动入库或任一分数未严格大于阈值时返回 null，交由人工审批。
 */
import {
  type DecideKnowledgeCandidateRequest,
  type KnowledgeAssessment,
  KnowledgeCandidateDecision,
  type Scorecard,
} from '@knowframe/shared'

export const AUTO_APPROVE_DECIDED_BY = 'auto-policy'

export interface AutoApprovePolicy {
  enabled: boolean
  /** 严格大于该分数（例如 90 表示必须 > 90，即 91–100） */
  minScore: number
}

export function evaluateAutoApprove(
  assessment: KnowledgeAssessment,
  scorecard: Scorecard | null,
  policy: AutoApprovePolicy,
): DecideKnowledgeCandidateRequest | null {
  if (!policy.enabled || !scorecard) return null
  if (assessment.score <= policy.minScore || scorecard.score <= policy.minScore) return null
  return {
    decision: KnowledgeCandidateDecision.APPROVE,
    decidedBy: AUTO_APPROVE_DECIDED_BY,
    note: `自动入库：Agent 评估 ${assessment.score} 分、bot 校验 ${scorecard.score} 分，均大于 ${policy.minScore} 分`,
  }
}
