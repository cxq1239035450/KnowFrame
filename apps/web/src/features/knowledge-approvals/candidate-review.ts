/**
 * @file 入库候选双审结论与批量审批
 * @description 把 Agent 入库评估与 bot 评分表合并成一个“双审结论”（一致建议入库 / 有分歧 / 一致不建议 / 需人工判断），拆分带“a · b · c”前缀的机器标题，规划批量通过或驳回的目标（有分歧或没有归属企业的候选不参与批量通过），汇总批量结果，以及在抽屉中找“下一条”待审批候选；纯函数，规则与 shared 中的 classifyCandidateAudit 一致。
 */
import {
  CandidateAuditVerdict,
  classifyCandidateAudit,
  type KnowledgeCandidate,
  KnowledgeCandidateDecision,
} from '@knowframe/shared'
import { canDecide } from './candidate-status'

export type DualReviewTone = 'success' | 'warning' | 'neutral'

export interface DualReview {
  verdict: CandidateAuditVerdict | undefined
  label: string
  tone: DualReviewTone
  /** 例如“Agent 72 · bot 68”；两方都没有分数时为空 */
  scores: string
  reasons: string[]
}

const VERDICT_VIEW: Record<CandidateAuditVerdict, { label: string; tone: DualReviewTone }> = {
  [CandidateAuditVerdict.CONSENSUS_APPROVE]: { label: '一致建议入库', tone: 'success' },
  [CandidateAuditVerdict.CONSENSUS_REJECT]: { label: '一致不建议', tone: 'neutral' },
  [CandidateAuditVerdict.CONFLICT]: { label: '有分歧', tone: 'warning' },
  [CandidateAuditVerdict.NORMAL_REVIEW]: { label: '需人工判断', tone: 'neutral' },
}

type DualReviewInput = Pick<KnowledgeCandidate, 'assessment' | 'scorecard'>

export function describeDualReview(candidate: DualReviewInput): DualReview {
  const scores = [
    candidate.assessment ? `Agent ${candidate.assessment.score}` : null,
    candidate.scorecard ? `bot ${candidate.scorecard.score}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const result = classifyCandidateAudit({
    assessment: candidate.assessment,
    scorecard: candidate.scorecard,
  })
  // 评分表异常即使没有评估也算分歧；其余情况没有评估时还谈不上双审结论
  if (!candidate.assessment && result.verdict !== CandidateAuditVerdict.CONFLICT) {
    return { verdict: undefined, label: '评估未完成', tone: 'neutral', scores, reasons: [] }
  }
  return {
    verdict: result.verdict,
    ...VERDICT_VIEW[result.verdict],
    scores,
    reasons: result.reasons,
  }
}

export interface CandidateTitleParts {
  /** 标题前面的机器前缀，例如“阀门 · YouTube Shorts · 美国”；没有时为空 */
  meta: string
  main: string
}

const TITLE_SEPARATOR = ' · '

/** 至少三段“a · b · c”才拆分，避免把普通标题里的间隔号误判为前缀 */
export function splitCandidateTitle(title: string): CandidateTitleParts {
  const segments = title.split(TITLE_SEPARATOR).map(item => item.trim())
  const main = segments.at(-1)
  if (segments.length < 3 || !main || segments.some(item => !item)) return { meta: '', main: title }
  return { meta: segments.slice(0, -1).join(TITLE_SEPARATOR), main }
}

export interface BatchPlan {
  targets: string[]
  /** 不参与本次批量操作的候选：已不是待审批，或批量通过时没有归属企业、双审有分歧 */
  skipped: { id: string; reason: string }[]
}

export function planBatchDecision(
  candidates: readonly Pick<
    KnowledgeCandidate,
    'id' | 'status' | 'profileId' | 'assessment' | 'scorecard'
  >[],
  decision: KnowledgeCandidateDecision,
): BatchPlan {
  const plan: BatchPlan = { targets: [], skipped: [] }
  for (const candidate of candidates) {
    if (!canDecide(candidate)) {
      plan.skipped.push({ id: candidate.id, reason: '已不是待审批状态' })
    } else if (decision === KnowledgeCandidateDecision.APPROVE && !candidate.profileId) {
      plan.skipped.push({ id: candidate.id, reason: '没有归属企业，只能驳回' })
    } else if (
      decision === KnowledgeCandidateDecision.APPROVE &&
      describeDualReview(candidate).verdict === CandidateAuditVerdict.CONFLICT
    ) {
      plan.skipped.push({ id: candidate.id, reason: '双审有分歧，需要逐条复核' })
    } else {
      plan.targets.push(candidate.id)
    }
  }
  return plan
}

export interface BatchResult {
  succeeded: string[]
  failed: { id: string; error: string }[]
}

export function summarizeBatchResult(result: BatchResult, skipped = 0): string {
  const parts = [`成功 ${result.succeeded.length} 条`, `失败 ${result.failed.length} 条`]
  if (skipped > 0) parts.push(`跳过 ${skipped} 条`)
  const summary = parts.join('，')
  const firstError = result.failed[0]?.error
  return firstError ? `${summary}。失败原因：${firstError}` : summary
}

/** 当前候选之后的下一条待审批候选；后面没有时回到列表前面找，都没有时返回 undefined */
export function findNextCandidateId(
  items: readonly Pick<KnowledgeCandidate, 'id' | 'status'>[],
  currentId: string,
): string | undefined {
  const index = items.findIndex(item => item.id === currentId)
  const ordered = index < 0 ? items : [...items.slice(index + 1), ...items.slice(0, index)]
  return ordered.find(item => item.id !== currentId && canDecide(item))?.id
}
