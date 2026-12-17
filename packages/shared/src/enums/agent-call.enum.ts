/**
 * @file Agent 调用枚举
 * @description 能力与接入层方法一一对应，业务反馈和技术执行状态独立统计。
 */
export const AgentOperation = {
  DRAFT_VIDEO_SCRIPT: 'draftVideoScript',
  AUTHOR_VIDEO_COMPOSITION: 'authorVideoComposition',
  COLLECT_INTEL: 'collectIntel',
  ANALYZE_VIDEO: 'analyzeVideo',
  ASSESS_KNOWLEDGE_CANDIDATE: 'assessKnowledgeCandidate',
  COLLECT_SOCIAL_VIDEOS: 'collectSocialVideos',
  INFER_AUDIENCE_PERSONA: 'inferAudiencePersona',
  SUMMARIZE_SOCIAL_TRENDS: 'summarizeSocialTrends',
  ANSWER_ASSISTANT: 'answerAssistant',
  PROFILE_ENTERPRISE: 'profileEnterprise',
  SUMMARIZE_REVIEW_LESSONS: 'summarizeReviewLessons',
  GENERATE_PRODUCT_VIEWS: 'generateProductViews',
  GENERATE_CHARACTER_SHEET: 'generateCharacterSheet',
  PROPOSE_MATERIAL_NEEDS: 'proposeMaterialNeeds',
  GENERATE_MATERIAL_IMAGE: 'generateMaterialImage',
} as const
export type AgentOperation = (typeof AgentOperation)[keyof typeof AgentOperation]

export const AgentCallStatus = {
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
} as const
export type AgentCallStatus = (typeof AgentCallStatus)[keyof typeof AgentCallStatus]

export const AgentFeedbackKind = {
  OUTPUT: 'output',
  REVIEW: 'review',
  COMPOSE: 'compose',
  RATING: 'rating',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  AUTO_APPROVED: 'auto-approved',
  APPLIED: 'applied',
  PARTIALLY_APPLIED: 'partially-applied',
  DISMISSED: 'dismissed',
} as const
export type AgentFeedbackKind = (typeof AgentFeedbackKind)[keyof typeof AgentFeedbackKind]
