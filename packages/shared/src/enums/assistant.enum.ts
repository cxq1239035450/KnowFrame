/**
 * @file 首页助手枚举
 * @description 定义首页 Agent 对话中消息的角色、状态，建议操作的类型、风险分级与执行状态，入库候选的双审一致性判定，会话作用范围（首页或某个视频生成任务），以及对话工具的名称、风险分级、调用状态、待确认单的确认决定与草稿修改提案的处理结果枚举。
 */

/** 消息角色 */
export const AssistantMessageRole = {
  USER: 'user',
  ASSISTANT: 'assistant',
} as const
export type AssistantMessageRole = (typeof AssistantMessageRole)[keyof typeof AssistantMessageRole]

/** 消息状态：用户消息直接为 completed；Agent 回答 running（排队或回答中）→ completed，失败为 failed，可重新回答 */
export const AssistantMessageStatus = {
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type AssistantMessageStatus =
  (typeof AssistantMessageStatus)[keyof typeof AssistantMessageStatus]

/**
 * Agent 回答附带的建议操作类型：
 * - navigate：L0 只读跳转到功能页
 * - collect-news / collect-social / retry-collection-review / draft-video-script：L1 低风险任务触发
 * - decide-candidate：L2 高置信双审一致候选审批（严禁对分歧项或对外发布生成自动操作）
 */
export const AssistantActionType = {
  /** 跳转到某个功能页 */
  NAVIGATE: 'navigate',
  /** 发起热点资讯采集 */
  COLLECT_NEWS: 'collect-news',
  /** 发起四平台爆款内容采集 */
  COLLECT_SOCIAL: 'collect-social',
  /** 重新触发采集批次的 bot 校验 */
  RETRY_COLLECTION_REVIEW: 'retry-collection-review',
  /** 审批双审结论一致的入库候选 */
  DECIDE_CANDIDATE: 'decide-candidate',
  /** 创建短视频脚本生成草稿任务 */
  DRAFT_VIDEO_SCRIPT: 'draft-video-script',
} as const
export type AssistantActionType = (typeof AssistantActionType)[keyof typeof AssistantActionType]

/** 建议操作风险分级：L0 只读跳转，L1 低风险异步任务，L2 写知识库需人工二次确认 */
export const AssistantActionTier = {
  L0: 'L0',
  L1: 'L1',
  L2: 'L2',
} as const
export type AssistantActionTier = (typeof AssistantActionTier)[keyof typeof AssistantActionTier]

/** 可执行建议操作的状态 */
export const AssistantActionExecutionStatus = {
  PENDING: 'pending',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
} as const
export type AssistantActionExecutionStatus =
  (typeof AssistantActionExecutionStatus)[keyof typeof AssistantActionExecutionStatus]

/** 入库候选的双审（Rakazo bot 评分表 + 入库评估 Agent）一致性分级 */
export const CandidateAuditVerdict = {
  /** 双审高分一致推荐通过（可由首页 Agent 建议一键通过） */
  CONSENSUS_APPROVE: 'consensus-approve',
  /** 双审一致低分建议驳回（可由首页 Agent 建议一键驳回） */
  CONSENSUS_REJECT: 'consensus-reject',
  /** Bot 评分表自身异常，或 Bot 与评估 Agent 严重冲突（必须人工复核，禁止一键审批） */
  CONFLICT: 'conflict',
  /** 常规中间分段待人工审批 */
  NORMAL_REVIEW: 'normal-review',
} as const
export type CandidateAuditVerdict =
  (typeof CandidateAuditVerdict)[keyof typeof CandidateAuditVerdict]

/**
 * 对话工具的风险分级：read 只读自动执行，proposal 只登记草稿修改提案（由用户在页面审阅后应用），
 * L1 低风险任务在用户明确指令下直接执行，L2 高影响写操作只生成待确认单
 */
export const AssistantToolTier = {
  READ: 'read',
  PROPOSAL: 'proposal',
  L1: 'L1',
  L2: 'L2',
} as const
export type AssistantToolTier = (typeof AssistantToolTier)[keyof typeof AssistantToolTier]

/**
 * 工具调用状态：
 * - executed：read / L1 已自动执行
 * - pending-confirmation：L2 待用户确认（点击卡片或下一句回复“确认执行”）
 * - confirmed：L2 已确认并执行成功
 * - cancelled：L2 已取消
 * - failed：参数校验或执行失败（L2 可重新确认）
 * - proposed：草稿修改提案已登记，等待用户审阅
 * - applied / partially-applied：用户应用了提案的全部或部分修改
 * - dismissed：用户放弃了提案
 * - superseded：同一会话中有了更新的提案，旧提案不再处理
 */
export const AssistantToolCallStatus = {
  EXECUTED: 'executed',
  PENDING_CONFIRMATION: 'pending-confirmation',
  CONFIRMED: 'confirmed',
  CANCELLED: 'cancelled',
  FAILED: 'failed',
  PROPOSED: 'proposed',
  APPLIED: 'applied',
  PARTIALLY_APPLIED: 'partially-applied',
  DISMISSED: 'dismissed',
  SUPERSEDED: 'superseded',
} as const
export type AssistantToolCallStatus =
  (typeof AssistantToolCallStatus)[keyof typeof AssistantToolCallStatus]

/** 用户对 L2 待确认单的决定 */
export const AssistantToolDecision = {
  CONFIRM: 'confirm',
  CANCEL: 'cancel',
} as const
export type AssistantToolDecision =
  (typeof AssistantToolDecision)[keyof typeof AssistantToolDecision]

/** 用户对草稿修改提案的处理结果；应用时草稿的写入走视频草稿保存接口，这里只记录结果 */
export const AssistantProposalDecision = {
  APPLIED: 'applied',
  DISMISSED: 'dismissed',
} as const
export type AssistantProposalDecision =
  (typeof AssistantProposalDecision)[keyof typeof AssistantProposalDecision]

/**
 * 不经过模型、由系统直接写入的回答所记录的引擎：
 * - tool-confirm：用户回复“确认执行”/“取消”后处理待确认单的结果
 * - script-follow-up：对话中创建或改写的脚本写完（或失败）后，系统在原会话中追加的跟进
 */
export const AssistantSystemEngine = {
  TOOL_CONFIRM: 'tool-confirm',
  SCRIPT_FOLLOW_UP: 'script-follow-up',
} as const
export type AssistantSystemEngine =
  (typeof AssistantSystemEngine)[keyof typeof AssistantSystemEngine]

/**
 * 会话作用范围：global 为首页会话；video_generation 为某个视频生成任务的创作助手会话，只能使用该任务的视频工具；
 * video_brief 为新建脚本时的对话，只整理脚本要点与创意方向，任务创建后转为该任务的 video_generation 会话
 */
export const AssistantConversationScope = {
  GLOBAL: 'global',
  VIDEO_GENERATION: 'video_generation',
  VIDEO_BRIEF: 'video_brief',
} as const
export type AssistantConversationScope =
  (typeof AssistantConversationScope)[keyof typeof AssistantConversationScope]

/** 首页对话可调用的工具，前后端统一识别 */
export const AssistantToolName = {
  LIST_INTEL_TOPICS: 'list_intel_topics',
  LIST_INTEL_ITEMS: 'list_intel_items',
  LIST_SOCIAL_VIDEOS: 'list_social_videos',
  GET_SOCIAL_VIDEO: 'get_social_video',
  LIST_AUDIENCE_PERSONAS: 'list_audience_personas',
  GET_INTEL_COLLECTION: 'get_intel_collection',
  UPSERT_INTEL_TOPIC: 'upsert_intel_topic',
  START_NEWS_COLLECTION: 'start_news_collection',
  START_SOCIAL_COLLECTION: 'start_social_collection',
  RETRY_INTEL_TASK: 'retry_intel_task',
  REGENERATE_PERSONA: 'regenerate_persona',
  SEARCH_KNOWLEDGE: 'search_knowledge',
  LIST_KNOWLEDGE_CANDIDATES: 'list_knowledge_candidates',
  GET_KNOWLEDGE_CANDIDATE: 'get_knowledge_candidate',
  RETRY_CANDIDATE_ASSESS: 'retry_candidate_assess',
  DECIDE_KNOWLEDGE_CANDIDATE: 'decide_knowledge_candidate',
  LIST_VIDEO_GENERATIONS: 'list_video_generations',
  GET_VIDEO_GENERATION: 'get_video_generation',
  GET_PUBLICATION_STATS: 'get_publication_stats',
  CREATE_VIDEO_SCRIPT: 'create_video_script',
  REVISE_VIDEO_SCRIPT: 'revise_video_script',
  UPDATE_PUBLISH_COPY: 'update_publish_copy',
  RENDER_VIDEO_GENERATION: 'render_video_generation',
  PUBLISH_VIDEO_RENDER: 'publish_video_render',
  GET_VIDEO_DRAFT: 'get_video_draft',
  LIST_VIDEO_IMAGES: 'list_video_images',
  GET_PRODUCTION_REVIEW: 'get_production_review',
  LIST_MATERIAL_NEEDS: 'list_material_needs',
  GET_PRODUCT_VIEWS: 'get_product_views',
  PREVIEW_CLIP_PLAN: 'preview_clip_plan',
  PROPOSE_VIDEO_DRAFT_PATCH: 'propose_video_draft_patch',
  GET_VIDEO_BRIEF_OPTIONS: 'get_video_brief_options',
  PROPOSE_VIDEO_BRIEF: 'propose_video_brief',
  PROPOSE_CREATIVE_DIRECTIONS: 'propose_creative_directions',
} as const
export type AssistantToolName = (typeof AssistantToolName)[keyof typeof AssistantToolName]

/** retry_intel_task 重跑的对象：批次 bot 校验或爆款规律总结 */
export const IntelRetryTarget = {
  REVIEW: 'review',
  SUMMARY: 'summary',
} as const
export type IntelRetryTarget = (typeof IntelRetryTarget)[keyof typeof IntelRetryTarget]
