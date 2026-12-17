/**
 * @file 首页助手 schema
 * @description 定义 Agent 对话的会话（含作用范围：首页或某个视频生成任务）、消息、分级建议操作（L0 页面跳转、L1 低风险采集/重校验/脚本草稿生成、L2 双审一致候选审批）及其确认执行结果记录的请求结构，以及回答中的工具调用轨迹（read 自动执行、proposal 草稿修改提案、L1 直接执行、L2 待确认单）、待确认单确认/取消与提案处理结果的请求结构，以及能否用文字回复确认待确认单的判定（只有恰好一张且不是对外发布时才可以）。
 */
import { z } from 'zod'
import {
  ASSISTANT_ACTION_LABEL_MAX_CHARS,
  ASSISTANT_CLICK_CONFIRM_ONLY_TOOLS,
  ASSISTANT_ACTION_REASON_MAX_CHARS,
  ASSISTANT_EXECUTION_SUMMARY_MAX_CHARS,
  ASSISTANT_MESSAGE_MAX_CHARS,
  ASSISTANT_TOOL_SUMMARY_MAX_CHARS,
  ASSISTANT_TOOL_TITLE_MAX_CHARS,
} from '../constants/home.constants'
import { VIDEO_DRAFT_PATCH_MAX_OPS } from '../constants/video-draft.constants'
import {
  ALL_SOCIAL_PLACEMENTS,
  INTEL_MAX_KEYWORD_LENGTH,
  INTEL_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_HASHTAGS,
} from '../constants/intel.constants'
import {
  DEFAULT_OUTPUT_LANGUAGE,
  DEFAULT_PUBLISH_MARKET,
  DEFAULT_PUBLISH_PLACEMENT,
} from '../constants/video-publish.constants'
import {
  VIDEO_DEFAULT_ASPECT_RATIO,
  VIDEO_DEFAULT_DURATION_SEC,
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_MAX_INPUT_TEXT,
} from '../constants/video-studio.constants'
import {
  AssistantActionExecutionStatus,
  AssistantActionType,
  AssistantConversationScope,
  AssistantMessageRole,
  AssistantMessageStatus,
  AssistantProposalDecision,
  AssistantToolCallStatus,
  AssistantToolDecision,
  AssistantToolName,
  AssistantToolTier,
} from '../enums/assistant.enum'
import { AppSection } from '../enums/dashboard.enum'
import { SocialPlacement } from '../enums/intel.enum'
import { KnowledgeCandidateDecision } from '../enums/knowledge.enum'
import {
  OutputLanguage,
  PublishMarket,
  PublishPlacement,
  VideoAspectRatio,
} from '../enums/video-studio.enum'
import { PaginationQuerySchema } from './common.schema'
import { TimeZoneSchema } from './dashboard.schema'
import { hashtagList } from './intel-social.schema'
import { VideoBriefStateSchema } from './video-brief.schema'
import { VideoDraftProposalSchema } from './video-draft-patch.schema'

const actionLabelField = () => z.string().trim().min(1).max(ASSISTANT_ACTION_LABEL_MAX_CHARS)

const actionReasonField = () => z.string().trim().min(1).max(ASSISTANT_ACTION_REASON_MAX_CHARS)

export const DEFAULT_ACTION_EXECUTION = {
  status: AssistantActionExecutionStatus.PENDING,
  resultSummary: null,
  executedAt: null,
} as const

/** 可执行建议操作的执行记录 */
export const AssistantActionExecutionSchema = z.object({
  status: z.enum(AssistantActionExecutionStatus),
  resultSummary: z.string().trim().max(ASSISTANT_EXECUTION_SUMMARY_MAX_CHARS).nullable(),
  executedAt: z.iso.datetime().nullable(),
})
export type AssistantActionExecution = z.infer<typeof AssistantActionExecutionSchema>

const executionField = () => AssistantActionExecutionSchema.default(DEFAULT_ACTION_EXECUTION)

const keywordsField = () =>
  z
    .array(z.string().trim().min(1).max(INTEL_MAX_KEYWORD_LENGTH))
    .max(INTEL_MAX_KEYWORDS)
    .transform(items => [...new Set(items)])

/** L0：跳转到功能页 */
export const AssistantNavigateActionSchema = z.object({
  type: z.literal(AssistantActionType.NAVIGATE),
  section: z.enum(AppSection),
  label: actionLabelField(),
})
export type AssistantNavigateAction = z.infer<typeof AssistantNavigateActionSchema>

/** L1：发起热点资讯采集 */
export const AssistantCollectNewsActionSchema = z.object({
  type: z.literal(AssistantActionType.COLLECT_NEWS),
  topicId: z.uuid().nullable().default(null),
  keywords: keywordsField().pipe(z.array(z.string()).min(1)),
  market: z.enum(PublishMarket).default(PublishMarket.GLOBAL),
  language: z.enum(OutputLanguage).nullable().default(null),
  label: actionLabelField(),
  reason: actionReasonField(),
  execution: executionField(),
})
export type AssistantCollectNewsAction = z.infer<typeof AssistantCollectNewsActionSchema>

/** L1：发起四平台爆款内容采集 */
export const AssistantCollectSocialActionSchema = z
  .object({
    type: z.literal(AssistantActionType.COLLECT_SOCIAL),
    topicId: z.uuid().nullable().default(null),
    keywords: keywordsField().default([]),
    hashtags: hashtagList(INTEL_TOPIC_MAX_HASHTAGS).default([]),
    placements: z
      .array(z.enum(SocialPlacement))
      .min(1)
      .default([...ALL_SOCIAL_PLACEMENTS])
      .transform(items => [...new Set(items)]),
    market: z.enum(PublishMarket).default(PublishMarket.GLOBAL),
    language: z.enum(OutputLanguage).nullable().default(null),
    label: actionLabelField(),
    reason: actionReasonField(),
    execution: executionField(),
  })
  .refine(value => value.keywords.length + value.hashtags.length >= 1, {
    message: '至少包含一个关键词或 Hashtag',
    path: ['keywords'],
  })
export type AssistantCollectSocialAction = z.infer<typeof AssistantCollectSocialActionSchema>

/** L1：对校验失败或评分表异常的采集批次重新触发 bot 校验 */
export const AssistantRetryCollectionReviewActionSchema = z.object({
  type: z.literal(AssistantActionType.RETRY_COLLECTION_REVIEW),
  collectionId: z.uuid(),
  label: actionLabelField(),
  reason: actionReasonField(),
  execution: executionField(),
})
export type AssistantRetryCollectionReviewAction = z.infer<
  typeof AssistantRetryCollectionReviewActionSchema
>

/** L2：审批双审结论一致的入库候选（分歧/异常候选禁止通过此动作一键审批） */
export const AssistantDecideCandidateActionSchema = z.object({
  type: z.literal(AssistantActionType.DECIDE_CANDIDATE),
  candidateId: z.uuid(),
  candidateTitle: z.string().trim().min(1).max(200),
  decision: z.enum(KnowledgeCandidateDecision),
  label: actionLabelField(),
  reason: actionReasonField(),
  execution: executionField(),
})
export type AssistantDecideCandidateAction = z.infer<typeof AssistantDecideCandidateActionSchema>

/** L1：基于知识库与热点创建短视频脚本草稿任务 */
export const AssistantDraftVideoScriptActionSchema = z.object({
  type: z.literal(AssistantActionType.DRAFT_VIDEO_SCRIPT),
  topicId: z.uuid().nullable().default(null),
  inputText: z.string().trim().min(1).max(VIDEO_MAX_INPUT_TEXT),
  placement: z.enum(PublishPlacement).default(DEFAULT_PUBLISH_PLACEMENT),
  market: z.enum(PublishMarket).default(DEFAULT_PUBLISH_MARKET),
  outputLanguage: z.enum(OutputLanguage).default(DEFAULT_OUTPUT_LANGUAGE),
  durationSec: z
    .number()
    .int()
    .min(VIDEO_DURATION_MIN_SEC)
    .max(VIDEO_DURATION_MAX_SEC)
    .default(VIDEO_DEFAULT_DURATION_SEC),
  aspectRatio: z.enum(VideoAspectRatio).default(VIDEO_DEFAULT_ASPECT_RATIO),
  label: actionLabelField(),
  reason: actionReasonField(),
  execution: executionField(),
})
export type AssistantDraftVideoScriptAction = z.infer<typeof AssistantDraftVideoScriptActionSchema>

/** Agent 回答附带的建议操作 */
export const AssistantActionSchema = z.discriminatedUnion('type', [
  AssistantNavigateActionSchema,
  AssistantCollectNewsActionSchema,
  AssistantCollectSocialActionSchema,
  AssistantRetryCollectionReviewActionSchema,
  AssistantDecideCandidateActionSchema,
  AssistantDraftVideoScriptActionSchema,
])
export type AssistantAction = z.infer<typeof AssistantActionSchema>

export type ExecutableAssistantAction = Exclude<AssistantAction, AssistantNavigateAction>

/** 一次工具调用的轨迹记录；L2 工具在用户确认前只登记为待确认单，不会执行 */
export const AssistantToolCallSchema = z.object({
  /** `<messageId>-step-<步数>-<序号>` */
  id: z.string().min(1).max(120),
  toolName: z.enum(AssistantToolName),
  tier: z.enum(AssistantToolTier),
  title: z.string().max(ASSISTANT_TOOL_TITLE_MAX_CHARS),
  /** 经工具入参 schema 校验后的参数；校验失败时为模型给出的原始参数 */
  args: z.record(z.string(), z.unknown()),
  status: z.enum(AssistantToolCallStatus),
  resultSummary: z.string().max(ASSISTANT_TOOL_SUMMARY_MAX_CHARS).nullable(),
  /** 待确认单的风险提示（如双审分歧、Bot 评分异常），前端标红展示 */
  warning: z.string().max(ASSISTANT_TOOL_SUMMARY_MAX_CHARS).nullable().default(null),
  targetSection: z.enum(AppSection).nullable(),
  /** 查询或操作对象的 id（批次、候选、生成任务等） */
  targetRefId: z.string().max(64).nullable(),
  executedAt: z.iso.datetime().nullable(),
  /** 草稿修改提案（只有登记成功的 proposal 分级调用有） */
  proposal: VideoDraftProposalSchema.optional(),
})
export type AssistantToolCall = z.infer<typeof AssistantToolCallSchema>

/**
 * 用户能否用文字回复（如“确认执行”）确认这些待确认单：只有恰好一张、且不是只能点击卡片确认的工具时才可以，
 * 避免一句话批量执行多项操作或执行对外发布
 */
export function canConfirmTicketsByText(
  tickets: ReadonlyArray<Pick<AssistantToolCall, 'toolName'>>,
): boolean {
  const [only] = tickets
  return (
    tickets.length === 1 &&
    only !== undefined &&
    !ASSISTANT_CLICK_CONFIRM_ONLY_TOOLS.includes(only.toolName)
  )
}
export const AssistantMessageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  role: z.enum(AssistantMessageRole),
  /** 用户的问题或 Agent 的回答（纯文本）；回答未完成时为空字符串 */
  content: z.string(),
  status: z.enum(AssistantMessageStatus),
  error: z.string().nullable(),
  /** 回答使用的 Agent 引擎 */
  engine: z.string().nullable(),
  actions: z.array(AssistantActionSchema),
  /** 本轮回答的工具调用轨迹与待确认操作单 */
  toolCalls: z.array(AssistantToolCallSchema).default([]),
  /** 回答对应的队列任务仍在排队或执行 */
  running: z.boolean(),
  /** 状态显示回答中，但队列中已没有对应任务，可以重新回答 */
  interrupted: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type AssistantMessage = z.infer<typeof AssistantMessageSchema>

export const AssistantConversationSchema = z.object({
  id: z.uuid(),
  /** 取第一条消息 */
  title: z.string(),
  /** 作用范围；旧版接口不返回，视为 global */
  scope: z.enum(AssistantConversationScope).optional(),
  /** 作用范围对应的对象 id，如视频生成任务 id；global 为 null */
  scopeId: z.uuid().nullable().optional(),
  /** 新建脚本会话的脚本要点；其他作用范围为 null 或不返回 */
  brief: VideoBriefStateSchema.nullable().optional(),
  lastMessageAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
})
export type AssistantConversation = z.infer<typeof AssistantConversationSchema>

/** 会话详情，消息按时间升序 */
export const AssistantConversationDetailSchema = AssistantConversationSchema.extend({
  messages: z.array(AssistantMessageSchema),
})
export type AssistantConversationDetail = z.infer<typeof AssistantConversationDetailSchema>

export const AssistantConversationListQuerySchema = PaginationQuerySchema

/** 取得或创建某个视频生成任务的创作助手会话 */
export const VideoGenerationConversationParamSchema = z.object({ generationId: z.uuid() })
export type VideoGenerationConversationParam = z.infer<
  typeof VideoGenerationConversationParamSchema
>
export type AssistantConversationListQuery = z.infer<typeof AssistantConversationListQuerySchema>

/** 发送一条消息；新建会话时同时发送第一条消息 */
export const SendAssistantMessageRequestSchema = z.object({
  content: z.string().trim().min(1, '请输入问题').max(ASSISTANT_MESSAGE_MAX_CHARS),
  /** 用户时区，Agent 按它理解“今天”“近 7 天” */
  timeZone: TimeZoneSchema.default('UTC'),
  /** 新建脚本会话发送时附带要点卡片的当前内容，服务端以它为准；其他作用范围不接受 */
  brief: VideoBriefStateSchema.optional(),
})
export type SendAssistantMessageRequest = z.input<typeof SendAssistantMessageRequestSchema>

/** 记录用户在对话中确认执行某条建议操作后的结果 */
export const RecordAssistantActionExecutionRequestSchema = z.object({
  status: z.enum([AssistantActionExecutionStatus.SUCCEEDED, AssistantActionExecutionStatus.FAILED]),
  resultSummary: z.string().trim().min(1).max(ASSISTANT_EXECUTION_SUMMARY_MAX_CHARS),
})
export type RecordAssistantActionExecutionRequest = z.infer<
  typeof RecordAssistantActionExecutionRequestSchema
>

/** 记录用户对草稿修改提案的处理结果；应用时草稿已通过视频草稿保存接口写入 */
export const RecordAssistantProposalRequestSchema = z
  .object({
    decision: z.enum(AssistantProposalDecision),
    /** 应用的修改项 id，放弃时为空数组 */
    appliedOpIds: z.array(z.string().min(1).max(8)).max(VIDEO_DRAFT_PATCH_MAX_OPS),
    /** 应用后保存的草稿版本，放弃时为当前草稿版本 */
    draftRevision: z.int().min(0),
  })
  .strict()
  .refine(
    value =>
      (value.decision === AssistantProposalDecision.APPLIED) === value.appliedOpIds.length > 0,
    { message: '应用时至少包含一个修改项，放弃时不能包含修改项', path: ['appliedOpIds'] },
  )
export type RecordAssistantProposalRequest = z.infer<typeof RecordAssistantProposalRequestSchema>

/** 确认执行或取消一条 L2 待确认单 */
export const ConfirmAssistantToolCallRequestSchema = z.object({
  decision: z.enum(AssistantToolDecision),
})
export type ConfirmAssistantToolCallRequest = z.infer<typeof ConfirmAssistantToolCallRequestSchema>
