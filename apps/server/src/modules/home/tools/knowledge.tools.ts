/**
 * @file 首页对话工具：知识库与入库审批
 * @description 知识库相关的 5 个对话工具：语义检索、入库候选查询与详情（附双审一致性判定）、重新评估候选（L1），以及审批候选（L2，只登记待确认单；预检时按 Bot 评分表与入库评估的双审结论给出风险提示，双审分歧或 Bot 评分异常时标红）。只调用知识库模块导出的服务。
 */
import {
  AssistantToolName,
  CandidateAuditVerdict,
  classifyCandidateAudit,
  DecideKnowledgeCandidateRequestSchema,
  type KnowledgeCandidate,
  KnowledgeCandidateDecision,
  KnowledgeCandidateStatus,
  KnowledgeSearchRequestSchema,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import type { KnowledgeCandidateReviewService } from '@modules/knowledge/candidates/knowledge-candidate-review.service'
import type { KnowledgeSearchService } from '@modules/knowledge/search/knowledge-search.service'
import type { HomeToolMap } from './home-tool.types'
import { pageSummary } from './tool-result'

export interface KnowledgeToolDeps {
  search: KnowledgeSearchService
  candidates: KnowledgeCandidateReviewService
}

type KnowledgeToolName =
  | typeof AssistantToolName.SEARCH_KNOWLEDGE
  | typeof AssistantToolName.LIST_KNOWLEDGE_CANDIDATES
  | typeof AssistantToolName.GET_KNOWLEDGE_CANDIDATE
  | typeof AssistantToolName.RETRY_CANDIDATE_ASSESS
  | typeof AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE

/** 经首页对话确认审批时记录的审批人 */
export const ASSISTANT_DECIDER = 'home-assistant'

const auditOf = (candidate: KnowledgeCandidate) =>
  classifyCandidateAudit({ assessment: candidate.assessment, scorecard: candidate.scorecard })

const candidateBrief = (candidate: KnowledgeCandidate) => {
  const audit = auditOf(candidate)
  return {
    id: candidate.id,
    title: candidate.title,
    source: candidate.source,
    kind: candidate.kind,
    status: candidate.status,
    botScore: candidate.scorecard?.score ?? null,
    botVerdict: candidate.scorecard?.verdict ?? null,
    agentScore: candidate.assessment?.score ?? null,
    agentRecommendation: candidate.assessment?.recommendation ?? null,
    auditVerdict: audit.verdict,
    auditReasons: audit.reasons,
  }
}

/** 双审结论与本次审批方向不一致或无法判定时给出风险提示 */
export function decideWarning(
  candidate: KnowledgeCandidate,
  decision: KnowledgeCandidateDecision,
): string | null {
  const audit = auditOf(candidate)
  const reasons = audit.reasons.join('；')
  switch (audit.verdict) {
    case CandidateAuditVerdict.CONFLICT:
      return `双审分歧 / Bot 评分异常，请先人工复核：${reasons}`
    case CandidateAuditVerdict.NORMAL_REVIEW:
      return `双审未形成一致结论（${reasons}），请确认已人工复核内容`
    case CandidateAuditVerdict.CONSENSUS_APPROVE:
      return decision === KnowledgeCandidateDecision.REJECT
        ? `双审一致推荐通过，但本次操作为驳回：${reasons}`
        : null
    case CandidateAuditVerdict.CONSENSUS_REJECT:
      return decision === KnowledgeCandidateDecision.APPROVE
        ? `双审一致建议驳回，但本次操作为通过：${reasons}`
        : null
  }
}

const DECISION_LABELS: Record<KnowledgeCandidateDecision, string> = {
  [KnowledgeCandidateDecision.APPROVE]: '通过',
  [KnowledgeCandidateDecision.REJECT]: '驳回',
}

export function createKnowledgeTools(
  deps: KnowledgeToolDeps,
): Pick<HomeToolMap, KnowledgeToolName> {
  return {
    [AssistantToolName.SEARCH_KNOWLEDGE]: {
      name: AssistantToolName.SEARCH_KNOWLEDGE,
      description: '在已入库的知识库中语义检索，返回条目、版本与来源（引用时注明条目 id）。',
      async execute(args) {
        const hits = await deps.search.search(KnowledgeSearchRequestSchema.parse(args))
        return { result: hits, summary: `检索到 ${hits.length} 条相关知识` }
      },
    },
    [AssistantToolName.LIST_KNOWLEDGE_CANDIDATES]: {
      name: AssistantToolName.LIST_KNOWLEDGE_CANDIDATES,
      description:
        '查询入库候选（可按状态、来源筛选），附 Bot 评分与入库评估的双审一致性判定（consensus-approve / consensus-reject / conflict / normal-review）。',
      async execute(args) {
        const page = await deps.candidates.list(args)
        return {
          result: { ...page, items: page.items.map(candidateBrief) },
          summary: pageSummary('入库候选', page),
        }
      },
    },
    [AssistantToolName.GET_KNOWLEDGE_CANDIDATE]: {
      name: AssistantToolName.GET_KNOWLEDGE_CANDIDATE,
      description: '查看一个入库候选的内容、双审结论、评估理由与审批记录。',
      async execute(args) {
        const candidate = await deps.candidates.get(args.id)
        return {
          result: {
            ...candidateBrief(candidate),
            content: candidate.content,
            sourceUrl: candidate.sourceUrl,
            assessmentReasons: candidate.assessment?.reasons ?? [],
            assessError: candidate.assessError,
            decision: candidate.decision,
          },
          summary: `入库候选「${candidate.title}」状态 ${candidate.status}`,
          targetRefId: candidate.id,
        }
      },
    },
    [AssistantToolName.RETRY_CANDIDATE_ASSESS]: {
      name: AssistantToolName.RETRY_CANDIDATE_ASSESS,
      description: '对评估失败或中断的入库候选重新执行入库评估。',
      async execute(args) {
        const candidate = await deps.candidates.retryAssessment(args.id)
        return {
          result: candidateBrief(candidate),
          summary: `已重新提交「${candidate.title}」的入库评估`,
          targetRefId: candidate.id,
        }
      },
    },
    [AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE]: {
      name: AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE,
      description:
        '审批一个待审批的入库候选（approve 通过后写入知识库，reject 驳回）。高影响操作：只会生成待确认单，由用户确认后才执行。',
      async preview(args) {
        const candidate = await deps.candidates.get(args.id)
        if (candidate.status !== KnowledgeCandidateStatus.PENDING) {
          throw BusinessException.invalidState(
            `入库候选「${candidate.title}」当前状态为 ${candidate.status}，只能审批待审批的候选`,
          )
        }
        return {
          title: `${DECISION_LABELS[args.decision]}入库候选「${candidate.title}」`,
          warning: decideWarning(candidate, args.decision),
          targetRefId: candidate.id,
        }
      },
      async execute(args) {
        const candidate = await deps.candidates.decide(
          args.id,
          DecideKnowledgeCandidateRequestSchema.parse({
            decision: args.decision,
            note: args.note,
            decidedBy: ASSISTANT_DECIDER,
          }),
        )
        return {
          result: candidateBrief(candidate),
          summary: `已${DECISION_LABELS[args.decision]}入库候选「${candidate.title}」`,
          targetRefId: candidate.id,
        }
      },
    },
  }
}
