/**
 * @file 知识库枚举
 * @description 定义知识条目类型（含从生成前审核问题归纳的审核经验），以及入库候选的来源、状态、Agent 评估建议与人工审批结论。
 */

/** 知识条目类型 */
export const KnowledgeEntryKind = {
  /** 情报中心写入的外部资料 */
  SOURCE: 'source',
  /** 审核通过后归档的作品与复盘 */
  WORK: 'work',
  /** 参考/竞品视频的分析结论 */
  ANALYSIS: 'analysis',
  /** Agent 从各版位爆款内容的评论与互动推断的分版位行业用户画像 */
  PERSONA: 'persona',
  /** Agent 从爆款内容采集批次归纳的爆款规律总结 */
  TREND: 'trend',
  /** Agent 阅读企业官网生成、经人工确认的企业画像 */
  ENTERPRISE: 'enterprise',
  /** Agent 从同一企业的生成前审核问题归纳、经人工审批的写稿经验 */
  REVIEW_LESSON: 'review-lesson',
} as const
export type KnowledgeEntryKind = (typeof KnowledgeEntryKind)[keyof typeof KnowledgeEntryKind]

/** 入库候选的来源 */
export const KnowledgeCandidateSource = {
  INTEL: 'intel',
  VIDEO_ANALYSIS: 'video-analysis',
  AUDIENCE_PERSONA: 'audience-persona',
  /** 爆款内容采集批次的爆款规律总结 */
  INTEL_SOCIAL_SUMMARY: 'intel-social-summary',
  /** 企业画像 */
  ENTERPRISE_PROFILE: 'enterprise-profile',
  /** 生成前审核问题归纳的审核经验 */
  VIDEO_REVIEW: 'video-review',
} as const
export type KnowledgeCandidateSource =
  (typeof KnowledgeCandidateSource)[keyof typeof KnowledgeCandidateSource]

/** 入库候选状态：assessing（Agent 评估中）→ pending（待人工审批）→ approved / rejected；评估失败为 failed，可重新评估 */
export const KnowledgeCandidateStatus = {
  ASSESSING: 'assessing',
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  FAILED: 'failed',
} as const
export type KnowledgeCandidateStatus =
  (typeof KnowledgeCandidateStatus)[keyof typeof KnowledgeCandidateStatus]

/** Agent 对能否入库的建议 */
export const KnowledgeAssessmentRecommendation = {
  ACCEPT: 'accept',
  REJECT: 'reject',
} as const
export type KnowledgeAssessmentRecommendation =
  (typeof KnowledgeAssessmentRecommendation)[keyof typeof KnowledgeAssessmentRecommendation]

/** 人工审批结论 */
export const KnowledgeCandidateDecision = {
  APPROVE: 'approve',
  REJECT: 'reject',
} as const
export type KnowledgeCandidateDecision =
  (typeof KnowledgeCandidateDecision)[keyof typeof KnowledgeCandidateDecision]
