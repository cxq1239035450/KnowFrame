/**
 * @file Bot 评分合理性与双审一致性审计
 * @description 纯函数与 Zod schema：对 Rakazo bot 生成的评分表执行零成本代码硬规则体检（结论与分数自相矛盾、总分与各维度均分严重偏离、需修改或不合格但缺少具体问题），并对入库候选交叉比对 Bot 评分表与入库评估 Agent 结论，划分为双审一致推荐、一致驳回、意见冲突/评分异常与常规待审四类。
 */
import { z } from 'zod'
import {
  SCORECARD_DIMENSION_MAX_SCORE,
  SCORECARD_MAX_SCORE,
  SCORECARD_VERDICT_LABELS,
} from '../constants/bot-review.constants'
import { CandidateAuditVerdict } from '../enums/assistant.enum'
import { ScorecardIssueSeverity, ScorecardVerdict } from '../enums/bot-review.enum'
import { KnowledgeAssessmentRecommendation } from '../enums/knowledge.enum'
import type { Scorecard } from './bot-review.schema'
import type { KnowledgeAssessment } from './knowledge-candidate.schema'

/** Bot 评分表硬规则异常类型 */
export const ScorecardAnomalyCode = {
  /** 结论与总分或高严重度问题自相矛盾 */
  VERDICT_SCORE_MISMATCH: 'verdict-score-mismatch',
  /** 总分与各维度折算百分制均分偏离过大 */
  DIMENSION_SCORE_DRIFT: 'dimension-score-drift',
  /** 结论要求修改或不合格，但未列出任何具体问题 */
  MISSING_ISSUES: 'missing-issues',
} as const
export type ScorecardAnomalyCode = (typeof ScorecardAnomalyCode)[keyof typeof ScorecardAnomalyCode]

export interface ScorecardAnomaly {
  code: ScorecardAnomalyCode
  message: string
}

export interface CandidateAuditResult {
  verdict: CandidateAuditVerdict
  reasons: string[]
  anomalies: ScorecardAnomaly[]
}

/** 总分与维度均分（折算为百分制）允许的最大偏差 */
export const SCORECARD_MAX_DIMENSION_DRIFT = 25

/** 双审总分差异达到该阈值时视为双审分歧 */
export const CANDIDATE_AUDIT_CONFLICT_DIFF = 25

/** 看板汇总的 Bot 评分表健康度统计 */
export const DashboardScorecardAuditSchema = z.object({
  total: z.number().int().min(0),
  pass: z.number().int().min(0),
  revise: z.number().int().min(0),
  fail: z.number().int().min(0),
  /** 触发硬规则异常（打分不合理）的评分表数量 */
  anomaly: z.number().int().min(0),
})
export type DashboardScorecardAudit = z.infer<typeof DashboardScorecardAuditSchema>

/** 看板汇总的待审批候选双审一致性分布 */
export const DashboardCandidateAuditSchema = z.object({
  pendingTotal: z.number().int().min(0),
  consensusApprove: z.number().int().min(0),
  consensusReject: z.number().int().min(0),
  conflict: z.number().int().min(0),
  normalReview: z.number().int().min(0),
})
export type DashboardCandidateAudit = z.infer<typeof DashboardCandidateAuditSchema>

export const EMPTY_SCORECARD_AUDIT: DashboardScorecardAudit = {
  total: 0,
  pass: 0,
  revise: 0,
  fail: 0,
  anomaly: 0,
}

export const EMPTY_CANDIDATE_AUDIT: DashboardCandidateAudit = {
  pendingTotal: 0,
  consensusApprove: 0,
  consensusReject: 0,
  conflict: 0,
  normalReview: 0,
}

/** 计算评分表各维度折算为 0–100 的均分 */
export function dimensionAverageScore100(scorecard: Pick<Scorecard, 'dimensions'>): number {
  if (scorecard.dimensions.length === 0) return 0
  const sum = scorecard.dimensions.reduce((acc, item) => acc + item.score, 0)
  return Math.round(
    (sum / scorecard.dimensions.length / SCORECARD_DIMENSION_MAX_SCORE) * SCORECARD_MAX_SCORE,
  )
}

/** 零 Token 硬规则校验：检查单张 Bot 评分表是否存在打分与结论自相矛盾或缺失依据 */
export function auditScorecard(scorecard: Scorecard): ScorecardAnomaly[] {
  const anomalies: ScorecardAnomaly[] = []
  const dimScore = dimensionAverageScore100(scorecard)
  const drift = Math.abs(scorecard.score - dimScore)

  if (scorecard.verdict === ScorecardVerdict.PASS && scorecard.score < 60) {
    anomalies.push({
      code: ScorecardAnomalyCode.VERDICT_SCORE_MISMATCH,
      message: `结论为合格，但总分仅 ${scorecard.score} 分`,
    })
  } else if (scorecard.verdict === ScorecardVerdict.FAIL && scorecard.score >= 75) {
    anomalies.push({
      code: ScorecardAnomalyCode.VERDICT_SCORE_MISMATCH,
      message: `总分达 ${scorecard.score} 分，结论却判为不合格`,
    })
  }

  const highIssues = scorecard.issues.filter(
    issue => issue.severity === ScorecardIssueSeverity.HIGH,
  )
  if (scorecard.verdict === ScorecardVerdict.PASS && highIssues.length > 0) {
    anomalies.push({
      code: ScorecardAnomalyCode.VERDICT_SCORE_MISMATCH,
      message: `存在 ${highIssues.length} 项高严重度问题，结论却判为合格`,
    })
  }

  if (drift >= SCORECARD_MAX_DIMENSION_DRIFT) {
    anomalies.push({
      code: ScorecardAnomalyCode.DIMENSION_SCORE_DRIFT,
      message: `总分 ${scorecard.score} 与各维度折算均分 ${dimScore} 偏差达 ${drift} 分`,
    })
  }

  if (
    (scorecard.verdict === ScorecardVerdict.REVISE ||
      scorecard.verdict === ScorecardVerdict.FAIL) &&
    scorecard.issues.length === 0
  ) {
    anomalies.push({
      code: ScorecardAnomalyCode.MISSING_ISSUES,
      message: `结论为${SCORECARD_VERDICT_LABELS[scorecard.verdict]}，但未列出任何具体问题`,
    })
  }

  return anomalies
}

/** 汇总一组评分表的结论与异常计数 */
export function summarizeScorecards(
  scorecards: readonly (Scorecard | null | undefined)[],
): DashboardScorecardAudit {
  const summary: DashboardScorecardAudit = { ...EMPTY_SCORECARD_AUDIT }
  for (const scorecard of scorecards) {
    if (!scorecard) continue
    summary.total += 1
    if (scorecard.verdict === ScorecardVerdict.PASS) summary.pass += 1
    else if (scorecard.verdict === ScorecardVerdict.REVISE) summary.revise += 1
    else summary.fail += 1
    if (auditScorecard(scorecard).length > 0) summary.anomaly += 1
  }
  return summary
}

/**
 * 交叉比对入库候选的 Bot 评分表与入库评估 Agent 结论：
 * - Bot 评分表存在硬规则异常，或两方结论/分数严重冲突 → conflict（禁止一键审批，交由人工复核）
 * - 两方一致高分通过 → consensus-approve
 * - 两方一致低分驳回 → consensus-reject
 * - 其余 → normal-review
 */
export function classifyCandidateAudit(input: {
  assessment: Pick<KnowledgeAssessment, 'recommendation' | 'score'> | null
  scorecard: Scorecard | null
}): CandidateAuditResult {
  const { assessment, scorecard } = input
  const anomalies = scorecard ? auditScorecard(scorecard) : []
  if (anomalies.length > 0) {
    return {
      verdict: CandidateAuditVerdict.CONFLICT,
      reasons: anomalies.map(item => `Bot 评分表异常：${item.message}`),
      anomalies,
    }
  }
  if (!assessment) {
    return {
      verdict: CandidateAuditVerdict.NORMAL_REVIEW,
      reasons: ['入库评估尚未完成'],
      anomalies,
    }
  }

  if (scorecard) {
    const diff = Math.abs(scorecard.score - assessment.score)
    const botPass = scorecard.verdict === ScorecardVerdict.PASS && scorecard.score >= 75
    const botLow = scorecard.verdict === ScorecardVerdict.FAIL || scorecard.score < 60
    const agentAccept = assessment.recommendation === KnowledgeAssessmentRecommendation.ACCEPT
    const agentReject = assessment.recommendation === KnowledgeAssessmentRecommendation.REJECT

    if (botPass && agentReject) {
      return {
        verdict: CandidateAuditVerdict.CONFLICT,
        reasons: [
          `Bot 评分 ${scorecard.score}（合格），但入库评估建议驳回（${assessment.score} 分）`,
        ],
        anomalies,
      }
    }
    if (botLow && agentAccept && assessment.score >= 75) {
      return {
        verdict: CandidateAuditVerdict.CONFLICT,
        reasons: [
          `Bot 评分仅 ${scorecard.score}（${SCORECARD_VERDICT_LABELS[scorecard.verdict]}），但入库评估建议通过（${assessment.score} 分）`,
        ],
        anomalies,
      }
    }
    if (diff >= CANDIDATE_AUDIT_CONFLICT_DIFF) {
      return {
        verdict: CandidateAuditVerdict.CONFLICT,
        reasons: [
          `Bot 评分（${scorecard.score}）与入库评估（${assessment.score}）分差达 ${diff} 分`,
        ],
        anomalies,
      }
    }
    if (agentAccept && assessment.score >= 80 && botPass) {
      return {
        verdict: CandidateAuditVerdict.CONSENSUS_APPROVE,
        reasons: [`Bot（${scorecard.score} 分）与入库评估（${assessment.score} 分）一致高分通过`],
        anomalies,
      }
    }
    if (agentReject && assessment.score <= 50 && botLow) {
      return {
        verdict: CandidateAuditVerdict.CONSENSUS_REJECT,
        reasons: [`Bot（${scorecard.score} 分）与入库评估（${assessment.score} 分）一致判定低质`],
        anomalies,
      }
    }
    return {
      verdict: CandidateAuditVerdict.NORMAL_REVIEW,
      reasons: [`Bot ${scorecard.score} 分，入库评估 ${assessment.score} 分，建议人工常规确认`],
      anomalies,
    }
  }

  // 无上游批次评分表的候选（如手动重新生成的画像），要求更高的单方评估阈值才归入高置信推荐
  if (
    assessment.recommendation === KnowledgeAssessmentRecommendation.ACCEPT &&
    assessment.score >= 85
  ) {
    return {
      verdict: CandidateAuditVerdict.CONSENSUS_APPROVE,
      reasons: [`入库评估高分推荐通过（${assessment.score} 分，无批次评分表冲突）`],
      anomalies,
    }
  }
  if (
    assessment.recommendation === KnowledgeAssessmentRecommendation.REJECT &&
    assessment.score <= 45
  ) {
    return {
      verdict: CandidateAuditVerdict.CONSENSUS_REJECT,
      reasons: [`入库评估明确建议驳回（${assessment.score} 分）`],
      anomalies,
    }
  }
  return {
    verdict: CandidateAuditVerdict.NORMAL_REVIEW,
    reasons: [`入库评估 ${assessment.score} 分，建议人工常规确认`],
    anomalies,
  }
}
