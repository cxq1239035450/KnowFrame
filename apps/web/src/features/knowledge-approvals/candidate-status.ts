/**
 * @file 入库候选展示配置与请求构造
 * @description 入库候选的状态、来源、Agent 建议的标签配置，状态筛选选项（含各状态数量；评估中、评估失败这类临时状态为 0 时隐藏），列表查询（含归属企业筛选）与审批请求构造，以及能否审批、能否通过（没有归属企业时不能通过）、能否重新评估的判断；纯函数。
 */
import {
  type DecideKnowledgeCandidateRequest,
  DecideKnowledgeCandidateRequestSchema,
  KNOWLEDGE_CANDIDATE_DEFAULT_DECIDER,
  KnowledgeAssessmentRecommendation,
  type KnowledgeCandidate,
  type KnowledgeCandidateDecision,
  type KnowledgeCandidateListQuery,
  KnowledgeCandidateSource,
  type KnowledgeCandidateStats,
  KnowledgeCandidateStatus,
} from '@knowframe/shared'

export interface TagMeta {
  label: string
  color: string
}

export const CANDIDATE_STATUS_META: Record<KnowledgeCandidateStatus, TagMeta> = {
  [KnowledgeCandidateStatus.ASSESSING]: { label: 'Agent 评估中', color: 'processing' },
  [KnowledgeCandidateStatus.PENDING]: { label: '待审批', color: 'warning' },
  [KnowledgeCandidateStatus.APPROVED]: { label: '已入库', color: 'success' },
  [KnowledgeCandidateStatus.REJECTED]: { label: '已驳回', color: 'default' },
  [KnowledgeCandidateStatus.FAILED]: { label: '评估失败', color: 'error' },
}

export const CANDIDATE_SOURCE_META: Record<KnowledgeCandidateSource, TagMeta> = {
  [KnowledgeCandidateSource.INTEL]: { label: '情报采集', color: 'blue' },
  [KnowledgeCandidateSource.VIDEO_ANALYSIS]: { label: '视频分析', color: 'purple' },
  [KnowledgeCandidateSource.AUDIENCE_PERSONA]: { label: '用户画像', color: 'cyan' },
  [KnowledgeCandidateSource.INTEL_SOCIAL_SUMMARY]: { label: '爆款规律总结', color: 'magenta' },
  [KnowledgeCandidateSource.ENTERPRISE_PROFILE]: { label: '企业画像', color: 'geekblue' },
  [KnowledgeCandidateSource.VIDEO_REVIEW]: { label: '审核经验整理', color: 'volcano' },
}

export const RECOMMENDATION_META: Record<KnowledgeAssessmentRecommendation, TagMeta> = {
  [KnowledgeAssessmentRecommendation.ACCEPT]: { label: '建议入库', color: 'success' },
  [KnowledgeAssessmentRecommendation.REJECT]: { label: '建议不入库', color: 'error' },
}

export const CANDIDATE_SOURCE_OPTIONS = Object.values(KnowledgeCandidateSource).map(value => ({
  value,
  label: CANDIDATE_SOURCE_META[value].label,
}))

export const ALL_STATUSES = 'all'
export type CandidateStatusFilter = KnowledgeCandidateStatus | typeof ALL_STATUSES
export const DEFAULT_STATUS_FILTER: CandidateStatusFilter = KnowledgeCandidateStatus.PENDING

const STATUS_FILTER_ORDER: readonly KnowledgeCandidateStatus[] = [
  KnowledgeCandidateStatus.PENDING,
  KnowledgeCandidateStatus.ASSESSING,
  KnowledgeCandidateStatus.FAILED,
  KnowledgeCandidateStatus.APPROVED,
  KnowledgeCandidateStatus.REJECTED,
]

const TRANSIENT_STATUSES: readonly KnowledgeCandidateStatus[] = [
  KnowledgeCandidateStatus.ASSESSING,
  KnowledgeCandidateStatus.FAILED,
]

/** 状态筛选选项；有统计数据时在标签后附上数量，临时状态数量为 0 且未被选中时不显示 */
export function buildStatusFilterOptions(
  stats: KnowledgeCandidateStats | undefined,
  current?: CandidateStatusFilter,
): { value: CandidateStatusFilter; label: string }[] {
  const visible = STATUS_FILTER_ORDER.filter(
    status =>
      !stats || status === current || !TRANSIENT_STATUSES.includes(status) || stats[status] > 0,
  )
  const options = visible.map(status => ({
    value: status as CandidateStatusFilter,
    label: stats
      ? `${CANDIDATE_STATUS_META[status].label} ${stats[status]}`
      : CANDIDATE_STATUS_META[status].label,
  }))
  return [...options, { value: ALL_STATUSES, label: '全部' }]
}

export function parseStatusFilter(value: string | null): CandidateStatusFilter {
  if (value === ALL_STATUSES) return ALL_STATUSES
  return STATUS_FILTER_ORDER.find(status => status === value) ?? DEFAULT_STATUS_FILTER
}

export function parseSourceFilter(value: string | null): KnowledgeCandidateSource | undefined {
  return Object.values(KnowledgeCandidateSource).find(source => source === value)
}

export interface CandidateFilters {
  page: number
  pageSize: number
  status: CandidateStatusFilter
  source?: KnowledgeCandidateSource
  profileId?: string
}

export function buildCandidateQuery(filters: CandidateFilters): KnowledgeCandidateListQuery {
  const { page, pageSize, status, source, profileId } = filters
  return {
    page,
    pageSize,
    ...(status === ALL_STATUSES ? {} : { status }),
    ...(source ? { source } : {}),
    ...(profileId ? { profileId } : {}),
  }
}

export type DecisionResult =
  { ok: true; value: DecideKnowledgeCandidateRequest } | { ok: false; error: string }

/** 构造审批请求：备注去掉首尾空白，为空时不发送 */
export function buildDecisionRequest(
  decision: KnowledgeCandidateDecision,
  note: string | undefined,
): DecisionResult {
  const parsed = DecideKnowledgeCandidateRequestSchema.safeParse({
    decision,
    note,
    decidedBy: KNOWLEDGE_CANDIDATE_DEFAULT_DECIDER,
  })
  if (!parsed.success) return { ok: false, error: '备注过长，请精简后再提交' }
  return { ok: true, value: parsed.data }
}

export function canDecide(candidate: Pick<KnowledgeCandidate, 'status'>): boolean {
  return candidate.status === KnowledgeCandidateStatus.PENDING
}

/** 归属企业在提交时确定、审批时不可更改；没有归属的待审批候选只能驳回 */
export function canApprove(candidate: Pick<KnowledgeCandidate, 'status' | 'profileId'>): boolean {
  return canDecide(candidate) && candidate.profileId !== null
}

/** 评估超过这个时间仍未完成，视为卡住（例如服务重启），允许重新评估 */
export const ASSESSMENT_STUCK_MS = 5 * 60_000

export function isAssessmentStuck(
  candidate: Pick<KnowledgeCandidate, 'status' | 'updatedAt'>,
  now: number,
): boolean {
  return (
    candidate.status === KnowledgeCandidateStatus.ASSESSING &&
    now - Date.parse(candidate.updatedAt) > ASSESSMENT_STUCK_MS
  )
}

export function canRetryAssessment(
  candidate: Pick<KnowledgeCandidate, 'status' | 'updatedAt'>,
  now: number,
): boolean {
  return candidate.status === KnowledgeCandidateStatus.FAILED || isAssessmentStuck(candidate, now)
}

export function isCandidateAssessing(candidate: Pick<KnowledgeCandidate, 'status'>): boolean {
  return candidate.status === KnowledgeCandidateStatus.ASSESSING
}
