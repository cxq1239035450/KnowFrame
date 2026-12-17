/**
 * @file 首页常量
 * @description 定义功能页名称、看板趋势天数、最近动态条数，首页 Agent 对话的消息长度、会话标题长度、建议操作数量与风险分级映射，以及对话工具的步数与数量上限、风险分级、只能点击卡片确认的工具、所属功能页与中文名称、视频草稿与新建脚本专用工具、每种会话作用范围可用的工具，系统直接写入的回答的来源名称。
 */
import {
  AssistantActionTier,
  AssistantActionType,
  AssistantConversationScope,
  AssistantSystemEngine,
  AssistantToolName,
  AssistantToolTier,
} from '../enums/assistant.enum'
import { AppSection } from '../enums/dashboard.enum'

/** 功能页名称，与左侧导航一致 */
export const APP_SECTION_LABELS: Record<AppSection, string> = {
  [AppSection.INTEL]: '情报中心',
  [AppSection.VIDEO_ANALYSIS]: '视频分析',
  [AppSection.VIDEO_STUDIO]: '视频生成',
  [AppSection.KNOWLEDGE]: '知识库',
  [AppSection.KNOWLEDGE_APPROVALS]: '入库审批',
}

/** 看板趋势小图覆盖的天数（含今天） */
export const DASHBOARD_TREND_DAYS = 7

/** 看板最近动态最多返回的条数 */
export const DASHBOARD_ACTIVITY_LIMIT = 12

/** 用户单条消息的最大字符数 */
export const ASSISTANT_MESSAGE_MAX_CHARS = 2000

/** Agent 单条回答的最大字符数，超出部分截断 */
export const ASSISTANT_REPLY_MAX_CHARS = 8000

/** 会话标题（取第一条消息）的最大字符数 */
export const ASSISTANT_TITLE_MAX_CHARS = 40

/** Agent 单次回答最多附带的建议操作数 */
export const ASSISTANT_MAX_ACTIONS = 4

/** 建议操作按钮文字的最大字符数 */
export const ASSISTANT_ACTION_LABEL_MAX_CHARS = 24

/** 建议操作推荐原因的最大字符数 */
export const ASSISTANT_ACTION_REASON_MAX_CHARS = 200

/** 建议操作执行结果摘要的最大字符数 */
export const ASSISTANT_EXECUTION_SUMMARY_MAX_CHARS = 200

/** 每种建议操作对应的风险分级 */
export const ASSISTANT_ACTION_TIERS: Record<AssistantActionType, AssistantActionTier> = {
  [AssistantActionType.NAVIGATE]: AssistantActionTier.L0,
  [AssistantActionType.COLLECT_NEWS]: AssistantActionTier.L1,
  [AssistantActionType.COLLECT_SOCIAL]: AssistantActionTier.L1,
  [AssistantActionType.RETRY_COLLECTION_REVIEW]: AssistantActionTier.L1,
  [AssistantActionType.DRAFT_VIDEO_SCRIPT]: AssistantActionTier.L1,
  [AssistantActionType.DECIDE_CANDIDATE]: AssistantActionTier.L2,
}

/** 单次回答最多执行的工具调用步数（每步可包含多个工具调用），防止死循环 */
export const ASSISTANT_MAX_TOOL_STEPS = 4

/** 单次回答最多记录的工具调用数，超出的调用请求直接丢弃 */
export const ASSISTANT_MAX_TOOL_CALLS = 16

/** 工具调用标题的最大字符数 */
export const ASSISTANT_TOOL_TITLE_MAX_CHARS = 80

/** 工具调用结果摘要与风险提示的最大字符数 */
export const ASSISTANT_TOOL_SUMMARY_MAX_CHARS = 300

/** 列表类工具单次最多返回的条数 */
export const ASSISTANT_TOOL_MAX_PAGE_SIZE = 20

/** 查看草稿工具单次最多返回的镜头数，不指定镜头时返回前这么多镜 */
export const ASSISTANT_DRAFT_TOOL_MAX_SHOTS = 20

/**
 * 每个对话工具的风险分级：会改动对外内容或调用外部服务（采集、发布文案、渲染、发布）以及改动采集配置、知识库的工具为 L2，
 * 只登记待确认单，由用户确认后执行；修改视频草稿只能登记提案（proposal），由用户审阅后在页面应用
 */
export const ASSISTANT_TOOL_TIERS: Record<AssistantToolName, AssistantToolTier> = {
  [AssistantToolName.LIST_INTEL_TOPICS]: AssistantToolTier.READ,
  [AssistantToolName.LIST_INTEL_ITEMS]: AssistantToolTier.READ,
  [AssistantToolName.LIST_SOCIAL_VIDEOS]: AssistantToolTier.READ,
  [AssistantToolName.GET_SOCIAL_VIDEO]: AssistantToolTier.READ,
  [AssistantToolName.LIST_AUDIENCE_PERSONAS]: AssistantToolTier.READ,
  [AssistantToolName.GET_INTEL_COLLECTION]: AssistantToolTier.READ,
  [AssistantToolName.UPSERT_INTEL_TOPIC]: AssistantToolTier.L2,
  [AssistantToolName.START_NEWS_COLLECTION]: AssistantToolTier.L2,
  [AssistantToolName.START_SOCIAL_COLLECTION]: AssistantToolTier.L2,
  [AssistantToolName.RETRY_INTEL_TASK]: AssistantToolTier.L1,
  [AssistantToolName.REGENERATE_PERSONA]: AssistantToolTier.L1,
  [AssistantToolName.SEARCH_KNOWLEDGE]: AssistantToolTier.READ,
  [AssistantToolName.LIST_KNOWLEDGE_CANDIDATES]: AssistantToolTier.READ,
  [AssistantToolName.GET_KNOWLEDGE_CANDIDATE]: AssistantToolTier.READ,
  [AssistantToolName.RETRY_CANDIDATE_ASSESS]: AssistantToolTier.L1,
  [AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE]: AssistantToolTier.L2,
  [AssistantToolName.LIST_VIDEO_GENERATIONS]: AssistantToolTier.READ,
  [AssistantToolName.GET_VIDEO_GENERATION]: AssistantToolTier.READ,
  [AssistantToolName.GET_PUBLICATION_STATS]: AssistantToolTier.READ,
  [AssistantToolName.CREATE_VIDEO_SCRIPT]: AssistantToolTier.L1,
  [AssistantToolName.REVISE_VIDEO_SCRIPT]: AssistantToolTier.L1,
  [AssistantToolName.UPDATE_PUBLISH_COPY]: AssistantToolTier.L2,
  [AssistantToolName.RENDER_VIDEO_GENERATION]: AssistantToolTier.L2,
  [AssistantToolName.PUBLISH_VIDEO_RENDER]: AssistantToolTier.L2,
  [AssistantToolName.GET_VIDEO_DRAFT]: AssistantToolTier.READ,
  [AssistantToolName.LIST_VIDEO_IMAGES]: AssistantToolTier.READ,
  [AssistantToolName.GET_PRODUCTION_REVIEW]: AssistantToolTier.READ,
  [AssistantToolName.LIST_MATERIAL_NEEDS]: AssistantToolTier.READ,
  [AssistantToolName.GET_PRODUCT_VIEWS]: AssistantToolTier.READ,
  [AssistantToolName.PREVIEW_CLIP_PLAN]: AssistantToolTier.READ,
  [AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH]: AssistantToolTier.PROPOSAL,
  [AssistantToolName.GET_VIDEO_BRIEF_OPTIONS]: AssistantToolTier.READ,
  [AssistantToolName.PROPOSE_VIDEO_BRIEF]: AssistantToolTier.PROPOSAL,
  [AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS]: AssistantToolTier.PROPOSAL,
}

/** 只能点击卡片确认、不接受文字回复确认的 L2 工具（对外公开且不可撤回） */
export const ASSISTANT_CLICK_CONFIRM_ONLY_TOOLS: readonly AssistantToolName[] = [
  AssistantToolName.PUBLISH_VIDEO_RENDER,
]

/** 每个对话工具结果所在的功能页，前端据此提供跳转 */
export const ASSISTANT_TOOL_SECTIONS: Record<AssistantToolName, AppSection> = {
  [AssistantToolName.LIST_INTEL_TOPICS]: AppSection.INTEL,
  [AssistantToolName.LIST_INTEL_ITEMS]: AppSection.INTEL,
  [AssistantToolName.LIST_SOCIAL_VIDEOS]: AppSection.INTEL,
  [AssistantToolName.GET_SOCIAL_VIDEO]: AppSection.INTEL,
  [AssistantToolName.LIST_AUDIENCE_PERSONAS]: AppSection.INTEL,
  [AssistantToolName.GET_INTEL_COLLECTION]: AppSection.INTEL,
  [AssistantToolName.UPSERT_INTEL_TOPIC]: AppSection.INTEL,
  [AssistantToolName.START_NEWS_COLLECTION]: AppSection.INTEL,
  [AssistantToolName.START_SOCIAL_COLLECTION]: AppSection.INTEL,
  [AssistantToolName.RETRY_INTEL_TASK]: AppSection.INTEL,
  [AssistantToolName.REGENERATE_PERSONA]: AppSection.INTEL,
  [AssistantToolName.SEARCH_KNOWLEDGE]: AppSection.KNOWLEDGE,
  [AssistantToolName.LIST_KNOWLEDGE_CANDIDATES]: AppSection.KNOWLEDGE_APPROVALS,
  [AssistantToolName.GET_KNOWLEDGE_CANDIDATE]: AppSection.KNOWLEDGE_APPROVALS,
  [AssistantToolName.RETRY_CANDIDATE_ASSESS]: AppSection.KNOWLEDGE_APPROVALS,
  [AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE]: AppSection.KNOWLEDGE_APPROVALS,
  [AssistantToolName.LIST_VIDEO_GENERATIONS]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.GET_VIDEO_GENERATION]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.GET_PUBLICATION_STATS]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.CREATE_VIDEO_SCRIPT]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.REVISE_VIDEO_SCRIPT]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.UPDATE_PUBLISH_COPY]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.RENDER_VIDEO_GENERATION]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.PUBLISH_VIDEO_RENDER]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.GET_VIDEO_DRAFT]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.LIST_VIDEO_IMAGES]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.GET_PRODUCTION_REVIEW]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.LIST_MATERIAL_NEEDS]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.GET_PRODUCT_VIEWS]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.PREVIEW_CLIP_PLAN]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.GET_VIDEO_BRIEF_OPTIONS]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.PROPOSE_VIDEO_BRIEF]: AppSection.VIDEO_STUDIO,
  [AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS]: AppSection.VIDEO_STUDIO,
}

/** 系统直接写入的回答在消息下方展示的来源名称 */
export const ASSISTANT_SYSTEM_ENGINE_LABELS: Record<AssistantSystemEngine, string> = {
  [AssistantSystemEngine.TOOL_CONFIRM]: '确认指令',
  [AssistantSystemEngine.SCRIPT_FOLLOW_UP]: '脚本跟进',
}

/** 对话工具的中文名称，用于工具轨迹与待确认卡片 */
export const ASSISTANT_TOOL_LABELS: Record<AssistantToolName, string> = {
  [AssistantToolName.LIST_INTEL_TOPICS]: '查询行业采集配置',
  [AssistantToolName.LIST_INTEL_ITEMS]: '查询热点资讯',
  [AssistantToolName.LIST_SOCIAL_VIDEOS]: '查询爆款内容',
  [AssistantToolName.GET_SOCIAL_VIDEO]: '查看爆款详情',
  [AssistantToolName.LIST_AUDIENCE_PERSONAS]: '查询用户画像',
  [AssistantToolName.GET_INTEL_COLLECTION]: '查看采集批次',
  [AssistantToolName.UPSERT_INTEL_TOPIC]: '维护行业采集配置',
  [AssistantToolName.START_NEWS_COLLECTION]: '发起热点资讯采集',
  [AssistantToolName.START_SOCIAL_COLLECTION]: '发起爆款内容采集',
  [AssistantToolName.RETRY_INTEL_TASK]: '重跑批次校验或总结',
  [AssistantToolName.REGENERATE_PERSONA]: '重新生成用户画像',
  [AssistantToolName.SEARCH_KNOWLEDGE]: '检索知识库',
  [AssistantToolName.LIST_KNOWLEDGE_CANDIDATES]: '查询入库候选',
  [AssistantToolName.GET_KNOWLEDGE_CANDIDATE]: '查看入库候选',
  [AssistantToolName.RETRY_CANDIDATE_ASSESS]: '重新评估入库候选',
  [AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE]: '审批入库候选',
  [AssistantToolName.LIST_VIDEO_GENERATIONS]: '查询视频生成任务',
  [AssistantToolName.GET_VIDEO_GENERATION]: '查看视频生成任务',
  [AssistantToolName.GET_PUBLICATION_STATS]: '查询发布数据',
  [AssistantToolName.CREATE_VIDEO_SCRIPT]: '创建视频脚本任务',
  [AssistantToolName.REVISE_VIDEO_SCRIPT]: '改写视频脚本',
  [AssistantToolName.UPDATE_PUBLISH_COPY]: '修改发布文案',
  [AssistantToolName.RENDER_VIDEO_GENERATION]: '提交渲染成片',
  [AssistantToolName.PUBLISH_VIDEO_RENDER]: '发布成片到社媒',
  [AssistantToolName.GET_VIDEO_DRAFT]: '查看当前草稿',
  [AssistantToolName.LIST_VIDEO_IMAGES]: '查看任务图片',
  [AssistantToolName.GET_PRODUCTION_REVIEW]: '查看生成前审核',
  [AssistantToolName.LIST_MATERIAL_NEEDS]: '查看素材需求',
  [AssistantToolName.GET_PRODUCT_VIEWS]: '查看三视图状态',
  [AssistantToolName.PREVIEW_CLIP_PLAN]: '预估镜头生成',
  [AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH]: '提出草稿修改',
  [AssistantToolName.GET_VIDEO_BRIEF_OPTIONS]: '查看创建选项',
  [AssistantToolName.PROPOSE_VIDEO_BRIEF]: '整理脚本要点',
  [AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS]: '提出创意方向',
}

/** 只在视频生成任务的创作助手会话中提供的工具：任务由会话决定，首页会话不提供 */
export const ASSISTANT_VIDEO_DRAFT_TOOLS: readonly AssistantToolName[] = [
  AssistantToolName.GET_VIDEO_DRAFT,
  AssistantToolName.LIST_VIDEO_IMAGES,
  AssistantToolName.GET_PRODUCTION_REVIEW,
  AssistantToolName.LIST_MATERIAL_NEEDS,
  AssistantToolName.GET_PRODUCT_VIEWS,
  AssistantToolName.PREVIEW_CLIP_PLAN,
  AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
]

/** 只在新建脚本会话中提供的工具：查看可选项、整理脚本要点与提出创意方向，都不创建任务 */
export const ASSISTANT_VIDEO_BRIEF_TOOLS: readonly AssistantToolName[] = [
  AssistantToolName.GET_VIDEO_BRIEF_OPTIONS,
  AssistantToolName.PROPOSE_VIDEO_BRIEF,
  AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS,
]

/** 每种会话作用范围可用的工具，顺序即提供给模型的顺序 */
export const ASSISTANT_SCOPE_TOOLS: Record<
  AssistantConversationScope,
  readonly AssistantToolName[]
> = {
  [AssistantConversationScope.GLOBAL]: Object.values(AssistantToolName).filter(
    name =>
      !ASSISTANT_VIDEO_DRAFT_TOOLS.includes(name) && !ASSISTANT_VIDEO_BRIEF_TOOLS.includes(name),
  ),
  [AssistantConversationScope.VIDEO_GENERATION]: [
    ...ASSISTANT_VIDEO_DRAFT_TOOLS,
    AssistantToolName.SEARCH_KNOWLEDGE,
  ],
  [AssistantConversationScope.VIDEO_BRIEF]: [
    ...ASSISTANT_VIDEO_BRIEF_TOOLS,
    AssistantToolName.SEARCH_KNOWLEDGE,
    AssistantToolName.LIST_AUDIENCE_PERSONAS,
    AssistantToolName.LIST_SOCIAL_VIDEOS,
  ],
}
