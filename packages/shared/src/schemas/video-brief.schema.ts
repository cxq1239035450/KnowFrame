/**
 * @file 对话创建脚本 schema
 * @description 定义对话创建脚本的脚本要点（与新建生成任务表单同一套参数，全部可选，不含图片文件与企业画像）、字段来源、创意方向、要点状态（存放在新建脚本会话上，刷新后恢复），以及 Agent 提出要点与创意方向的工具入参、新建会话、保存要点与会话转为任务会话的请求结构。工具入参只用可转换为 JSON Schema 的基础类型。
 */
import { z } from 'zod'
import {
  VIDEO_BRIEF_DIRECTION_HOOK_MAX,
  VIDEO_BRIEF_DIRECTION_MAX_POINTS,
  VIDEO_BRIEF_DIRECTION_MAX_STEPS,
  VIDEO_BRIEF_DIRECTION_POINT_MAX,
  VIDEO_BRIEF_DIRECTION_STEP_MAX,
  VIDEO_BRIEF_DIRECTION_TITLE_MAX,
  VIDEO_BRIEF_MAX_DIRECTIONS,
  VIDEO_BRIEF_RATIONALE_MAX,
  VIDEO_MAX_CREATIVE_BRIEF,
} from '../constants/video-brief.constants'
import { VIDEO_MAX_CHARACTERS } from '../constants/character.constants'
import {
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_MAX_INPUT_TEXT,
  VIDEO_MAX_SHOTS,
  VIDEO_MAX_STYLE,
} from '../constants/video-studio.constants'
import { VIDEO_MAX_CORE_MESSAGE, VIDEO_MAX_TARGET_BUYER } from '../constants/video-trade.constants'
import { AssistantConversationScope } from '../enums/assistant.enum'
import { VideoBriefFieldSource } from '../enums/video-brief.enum'
import { VideoClipGuideMode, VideoClipModel, VideoClipSplitMode } from '../enums/video-clip.enum'
import { VideoContentTemplate } from '../enums/video-content-template.enum'
import {
  OutputLanguage,
  PublishMarket,
  PublishPlacement,
  VideoAspectRatio,
} from '../enums/video-studio.enum'
import {
  VideoCameraMotion,
  VideoContentDirection,
  VideoInquiryCtaId,
  VideoPace,
  VideoPrimaryFormat,
  VideoTone,
  VideoTradePresetId,
} from '../enums/video-trade.enum'

/** 脚本要点：与新建生成任务同一套参数，全部可选；未填的字段创建时取表单默认值 */
export const VideoBriefFieldsSchema = z.object({
  inputText: z
    .string()
    .trim()
    .max(VIDEO_MAX_INPUT_TEXT)
    .optional()
    .describe('文案与卖点：产品、卖点、事实与想表达的内容'),
  durationSec: z
    .int()
    .min(VIDEO_DURATION_MIN_SEC)
    .max(VIDEO_DURATION_MAX_SEC)
    .optional()
    .describe('时长（秒）'),
  aspectRatio: z.enum(VideoAspectRatio).optional().describe('画幅'),
  placement: z.enum(PublishPlacement).optional().describe('投放位置'),
  market: z.enum(PublishMarket).optional().describe('目标市场'),
  outputLanguage: z.enum(OutputLanguage).optional().describe('字幕与文案的输出语言'),
  contentStyle: z.string().trim().max(VIDEO_MAX_STYLE).optional().describe('内容风格'),
  visualStyle: z.string().trim().max(VIDEO_MAX_STYLE).optional().describe('画面风格'),
  topicId: z.uuid().optional().describe('行业采集配置 id，取自 get_video_brief_options'),
  clipAudio: z.boolean().optional().describe('是否生成画面原生声音'),
  captionsEnabled: z.boolean().optional().describe('是否在成片中烧录字幕'),
  contentTemplate: z
    .enum(VideoContentTemplate)
    .optional()
    .describe('创作模板：trade_product 外贸产品，free 自由创作'),
  presetId: z.enum(VideoTradePresetId).optional().describe('外贸预设，只在外贸产品模板下使用'),
  contentDirection: z
    .enum(VideoContentDirection)
    .optional()
    .describe('外贸内容方向，须属于所选预设'),
  primaryFormat: z.enum(VideoPrimaryFormat).optional().describe('外贸呈现形式'),
  pace: z.enum(VideoPace).optional().describe('外贸节奏'),
  tone: z.enum(VideoTone).optional().describe('外贸语气'),
  cameraMotion: z.enum(VideoCameraMotion).optional().describe('外贸运镜'),
  targetBuyer: z.string().trim().max(VIDEO_MAX_TARGET_BUYER).optional().describe('外贸目标采购商'),
  coreMessage: z.string().trim().max(VIDEO_MAX_CORE_MESSAGE).optional().describe('外贸核心信息'),
  ctaId: z.enum(VideoInquiryCtaId).optional().describe('外贸询盘动作'),
  characterIds: z
    .array(z.uuid())
    .max(VIDEO_MAX_CHARACTERS)
    .optional()
    .describe('角色卡 id，取自 get_video_brief_options'),
  clipSplitMode: z.enum(VideoClipSplitMode).optional().describe('镜头生成方式'),
  clipGuideMode: z
    .enum(VideoClipGuideMode)
    .optional()
    .describe('引导方式：reference 参考图，first_frame 首帧（需要用户上传首帧图）'),
  clipModel: z.enum(VideoClipModel).optional().describe('镜头模型'),
  creativeBrief: z
    .string()
    .trim()
    .max(VIDEO_MAX_CREATIVE_BRIEF)
    .optional()
    .describe('对话中确认的补充要求（不含所选创意方向）'),
})
export type VideoBriefFields = z.infer<typeof VideoBriefFieldsSchema>
export type VideoBriefFieldKey = keyof VideoBriefFields

export const VideoCreativeDirectionSchema = z.object({
  id: z
    .string()
    .regex(/^D[1-9]$/)
    .describe('方向编号，如 D1、D2'),
  title: z.string().trim().min(1).max(VIDEO_BRIEF_DIRECTION_TITLE_MAX).describe('一句话标题'),
  hook: z.string().trim().min(1).max(VIDEO_BRIEF_DIRECTION_HOOK_MAX).describe('开头 3 秒的钩子'),
  structure: z
    .array(z.string().trim().min(1).max(VIDEO_BRIEF_DIRECTION_STEP_MAX))
    .min(2)
    .max(VIDEO_BRIEF_DIRECTION_MAX_STEPS)
    .describe('按时间顺序的结构步骤'),
  sellingPoints: z
    .array(z.string().trim().min(1).max(VIDEO_BRIEF_DIRECTION_POINT_MAX))
    .max(VIDEO_BRIEF_DIRECTION_MAX_POINTS)
    .describe('卖点出现顺序'),
  shotCount: z.int().min(1).max(VIDEO_MAX_SHOTS).describe('预估镜头数'),
})
export type VideoCreativeDirection = z.infer<typeof VideoCreativeDirectionSchema>

/** 脚本要点状态：字段值、来源、创意方向与已附图片（图片文件留在浏览器，创建时随表单上传） */
export const VideoBriefStateSchema = z.object({
  fields: VideoBriefFieldsSchema,
  sources: z.partialRecord(
    z.enum(
      Object.keys(VideoBriefFieldsSchema.shape) as [VideoBriefFieldKey, ...VideoBriefFieldKey[]],
    ),
    z.enum(VideoBriefFieldSource),
  ),
  directions: z.array(VideoCreativeDirectionSchema).max(VIDEO_BRIEF_MAX_DIRECTIONS),
  selectedDirectionId: z
    .string()
    .regex(/^D[1-9]$/)
    .nullable(),
  hasImage: z.boolean(),
  hasFirstFrame: z.boolean(),
})
export type VideoBriefState = z.infer<typeof VideoBriefStateSchema>

export const EMPTY_VIDEO_BRIEF_STATE: VideoBriefState = {
  fields: {},
  sources: {},
  directions: [],
  selectedDirectionId: null,
  hasImage: false,
  hasFirstFrame: false,
}

export const GetVideoBriefOptionsToolArgsSchema = z.object({})

export const ProposeVideoBriefToolArgsSchema = z.object({
  set: VideoBriefFieldsSchema.describe('要填写或修改的要点字段，只写需要改动的字段'),
  rationale: z
    .string()
    .trim()
    .min(1)
    .max(VIDEO_BRIEF_RATIONALE_MAX)
    .describe('简要说明依据，如“用户说投 TikTok”'),
})
export type ProposeVideoBriefToolArgs = z.infer<typeof ProposeVideoBriefToolArgsSchema>

export const ProposeCreativeDirectionsToolArgsSchema = z.object({
  directions: z
    .array(VideoCreativeDirectionSchema)
    .min(2)
    .max(VIDEO_BRIEF_MAX_DIRECTIONS)
    .describe('2～3 个差异明显的创意方向，编号从 D1 起'),
  rationale: z
    .string()
    .trim()
    .min(1)
    .max(VIDEO_BRIEF_RATIONALE_MAX)
    .describe('依据：知识库、行业画像或爆款规律'),
})
export type ProposeCreativeDirectionsToolArgs = z.infer<
  typeof ProposeCreativeDirectionsToolArgsSchema
>

/** 新建一个新建脚本会话；可带入表单中已填的内容 */
export const CreateVideoBriefConversationRequestSchema = z.object({
  brief: VideoBriefStateSchema.optional(),
})
export type CreateVideoBriefConversationRequest = z.infer<
  typeof CreateVideoBriefConversationRequestSchema
>

/** 保存用户在要点卡片上的修改，不触发回答 */
export const UpdateVideoBriefRequestSchema = z.object({ brief: VideoBriefStateSchema })
export type UpdateVideoBriefRequest = z.infer<typeof UpdateVideoBriefRequestSchema>

/** 新建脚本会话在任务创建后转为该任务的创作助手会话，只能转换一次 */
export const ConvertAssistantConversationScopeRequestSchema = z.object({
  scope: z.literal(AssistantConversationScope.VIDEO_GENERATION),
  scopeId: z.uuid(),
})
export type ConvertAssistantConversationScopeRequest = z.infer<
  typeof ConvertAssistantConversationScopeRequestSchema
>
