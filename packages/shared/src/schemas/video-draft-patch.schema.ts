/**
 * @file 草稿修改提案 schema
 * @description 定义创作助手用来修改视频草稿的提案：模型给出的修改项（改脚本与提示词、改镜头字段、调整时长、插入 / 删除 / 移动镜头、绑定或移除配图、改镜头生成设置）与提案工具入参，以及服务端登记后保存在工具调用上的提案（每项补全 id、被修改字段的原值 before，配图别名解析为本任务的资源，记录基础草稿版本与用户的应用结果）。只用可转换为 JSON Schema 的基础类型，供大模型 Function Calling 使用。发布文案、参考图上传删除与三视图确认不在提案范围内。
 */
import { z } from 'zod'
import {
  VIDEO_DRAFT_PATCH_MAX_OPS,
  VIDEO_DRAFT_PATCH_RATIONALE_MAX,
} from '../constants/video-draft.constants'
import {
  VIDEO_MAX_CAPTION,
  VIDEO_MAX_NEGATIVE_PROMPT,
  VIDEO_MAX_PROMPT,
  VIDEO_MAX_SCRIPT,
  VIDEO_MAX_SHOT_VISUAL,
  VIDEO_MAX_SHOTS,
  VIDEO_MAX_TITLE,
} from '../constants/video-studio.constants'
import {
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipResolution,
  VideoClipSplitMode,
} from '../enums/video-clip.enum'
import { DraftPatchOpKind } from '../enums/video-draft.enum'
import { VideoResourceKind } from '../enums/video-reference.enum'
import { VideoImageAliasSchema } from '../video-image-alias'
import { VideoShotResourceSchema } from './video-reference.schema'

const shotField = (description: string) => z.int().min(1).max(VIDEO_MAX_SHOTS).describe(description)

export const ScriptUpdateOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.SCRIPT_UPDATE),
  title: z.string().trim().min(1).max(VIDEO_MAX_TITLE).optional(),
  script: z.string().trim().min(1).max(VIDEO_MAX_SCRIPT).optional().describe('完整的脚本正文'),
  videoPrompt: z.string().trim().min(1).max(VIDEO_MAX_PROMPT).optional().describe('画面提示词'),
  negativePrompt: z
    .string()
    .trim()
    .max(VIDEO_MAX_NEGATIVE_PROMPT)
    .optional()
    .describe('负面提示词，必须保留 on-screen text, subtitles, captions, watermark'),
})

export const ShotUpdateOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.SHOT_UPDATE),
  shot: shotField('镜头编号，从 1 开始'),
  visual: z.string().trim().min(1).max(VIDEO_MAX_SHOT_VISUAL).optional().describe('画面描述'),
  caption: z.string().trim().max(VIDEO_MAX_CAPTION).optional().describe('字幕，使用输出语言'),
  omitProductSheet: z.boolean().optional().describe('本镜不展示主产品，生成时不附带三视图'),
  startNewGroup: z.boolean().optional().describe('智能分组时从本镜开始新的生成片段'),
})

export const ShotsRetimeOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.SHOTS_RETIME),
  durations: z
    .array(z.number().positive())
    .min(1)
    .max(VIDEO_MAX_SHOTS)
    .describe('按顺序给出全部镜头的时长（秒，精确到 0.1），合计必须等于任务时长'),
})

export const ShotInsertOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.SHOT_INSERT),
  after: z
    .int()
    .min(0)
    .max(VIDEO_MAX_SHOTS)
    .describe('插在第几镜之后，0 表示插在最前面；新镜头的时长从这一镜（为 0 时从原第 1 镜）中分出'),
  visual: z.string().trim().min(1).max(VIDEO_MAX_SHOT_VISUAL),
  caption: z.string().trim().max(VIDEO_MAX_CAPTION),
  durationSec: z.number().positive().describe('新镜头的时长（秒）'),
})

export const ShotRemoveOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.SHOT_REMOVE),
  shot: shotField('要删除的镜头编号；它的时长并入前一镜（删除第 1 镜时并入下一镜）'),
})

export const ShotMoveOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.SHOT_MOVE),
  shot: shotField('要移动的镜头编号'),
  to: shotField('移动后的位置编号；镜头时长随镜头移动'),
})

export const ShotBindImageOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.SHOT_BIND_IMAGE),
  shot: shotField('镜头编号'),
  image: VideoImageAliasSchema.describe('图片别名，只能是 R 或 M 开头的参考图'),
  kind: z.enum(VideoResourceKind).optional().describe('资源类型：人物、道具或场景，默认道具'),
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .optional()
    .describe('资源名称，默认使用图片名称；其他镜头已用过这张图时沿用原名称'),
})

export const ShotUnbindImageOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.SHOT_UNBIND_IMAGE),
  shot: shotField('镜头编号'),
  image: VideoImageAliasSchema.describe('要移除的图片别名'),
})

export const ClipSettingsUpdateOpSchema = z.object({
  op: z.literal(DraftPatchOpKind.CLIP_SETTINGS_UPDATE),
  clipAudio: z.boolean().optional().describe('是否生成原生声音'),
  captionsEnabled: z.boolean().optional().describe('是否烧录字幕'),
  clipSplitMode: z.enum(VideoClipSplitMode).optional(),
  clipGuideMode: z.enum(VideoClipGuideMode).optional(),
  clipResolution: z.enum(VideoClipResolution).optional(),
  clipModel: z.enum(VideoClipModel).optional(),
})

/** 模型给出的一项修改 */
export const DraftPatchOpSchema = z.discriminatedUnion('op', [
  ScriptUpdateOpSchema,
  ShotUpdateOpSchema,
  ShotsRetimeOpSchema,
  ShotInsertOpSchema,
  ShotRemoveOpSchema,
  ShotMoveOpSchema,
  ShotBindImageOpSchema,
  ShotUnbindImageOpSchema,
  ClipSettingsUpdateOpSchema,
])
export type DraftPatchOp = z.infer<typeof DraftPatchOpSchema>

/** propose_video_draft_patch 的入参：基础版本由服务端补全 */
export const ProposeVideoDraftPatchToolArgsSchema = z.object({
  rationale: z
    .string()
    .trim()
    .min(1)
    .max(VIDEO_DRAFT_PATCH_RATIONALE_MAX)
    .describe('一两句话说明为什么这样改，展示给用户'),
  ops: z
    .array(DraftPatchOpSchema)
    .min(1)
    .max(VIDEO_DRAFT_PATCH_MAX_OPS)
    .describe('按顺序执行的修改项'),
})

const opId = () => z.string().min(1).max(8)
const textBefore = () => z.string().nullable().optional()

/** 登记后的修改项：服务端补全 id 与被修改字段的原值，用于判断用户之后的修改是否与提案冲突 */
export const StoredDraftPatchOpSchema = z.discriminatedUnion('op', [
  ScriptUpdateOpSchema.extend({
    id: opId(),
    before: z.object({
      title: textBefore(),
      script: textBefore(),
      videoPrompt: textBefore(),
      negativePrompt: textBefore(),
    }),
  }),
  ShotUpdateOpSchema.extend({
    id: opId(),
    before: z.object({
      visual: z.string().optional(),
      caption: z.string().optional(),
      omitProductSheet: z.boolean().optional(),
      startNewGroup: z.boolean().optional(),
    }),
  }),
  ShotsRetimeOpSchema.extend({ id: opId() }),
  ShotInsertOpSchema.extend({ id: opId() }),
  ShotRemoveOpSchema.extend({ id: opId() }),
  ShotMoveOpSchema.extend({ id: opId() }),
  ShotBindImageOpSchema.extend({ id: opId(), resource: VideoShotResourceSchema }),
  ShotUnbindImageOpSchema.extend({ id: opId(), imageId: z.uuid() }),
  ClipSettingsUpdateOpSchema.extend({
    id: opId(),
    before: z.object({
      clipAudio: z.boolean().optional(),
      captionsEnabled: z.boolean().optional(),
      clipSplitMode: z.enum(VideoClipSplitMode).optional(),
      clipGuideMode: z.enum(VideoClipGuideMode).optional(),
      clipResolution: z.enum(VideoClipResolution).nullable().optional(),
      clipModel: z.enum(VideoClipModel).nullable().optional(),
    }),
  }),
])
export type StoredDraftPatchOp = z.infer<typeof StoredDraftPatchOpSchema>

/** 登记在工具调用上的草稿修改提案 */
export const VideoDraftProposalSchema = z.object({
  /** 提案基于的草稿版本 */
  baseRevision: z.int().min(0),
  rationale: z.string().max(VIDEO_DRAFT_PATCH_RATIONALE_MAX),
  ops: z.array(StoredDraftPatchOpSchema).min(1).max(VIDEO_DRAFT_PATCH_MAX_OPS),
  /** 用户应用的修改项，未处理或放弃时没有 */
  appliedOpIds: z.array(opId()).max(VIDEO_DRAFT_PATCH_MAX_OPS).optional(),
  /** 应用后保存的草稿版本 */
  appliedRevision: z.int().min(0).optional(),
})
export type VideoDraftProposal = z.infer<typeof VideoDraftProposalSchema>
