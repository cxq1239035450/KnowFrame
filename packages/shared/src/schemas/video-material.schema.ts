/**
 * @file 素材拓展 schema
 * @description 定义素材拓展的需求项（目标镜头、用途、提示词、名称、状态、生成结果与各个版本）、需求清单、请 Agent 分析需求、保存待确认需求、确认生成、继续优化（在当前采用的图上按修改说明生成新版本）的请求与路径参数。版本 v1 是首次生成的图，之后每次继续优化新增一个版本，全部保留，由用户选择采用哪一版。提示词、用途与名称不能含【需实拍素材】或[待补充：…]标记：AI 图只作画面参考，不能代替实拍，也不能补充事实。镜头序号从 0 开始。
 */
import { z } from 'zod'
import {
  VIDEO_MAX_MATERIAL_INSTRUCTION,
  VIDEO_MAX_MATERIAL_NEEDS,
  VIDEO_MAX_MATERIAL_NOTE,
  VIDEO_MAX_MATERIAL_PROMPT,
  VIDEO_MAX_MATERIAL_PURPOSE,
} from '../constants/video-material.constants'
import { VIDEO_MAX_REFERENCE_NAME, VIDEO_MAX_SHOTS } from '../constants/video-studio.constants'
import { VideoMaterialNeedOrigin, VideoMaterialNeedStatus } from '../enums/video-material.enum'
import { hasVideoMissingMark, VIDEO_LIVE_FOOTAGE_MARK } from '../video-production-guards'

const MARK_MESSAGE = '不能包含【需实拍素材】或[待补充：…]标记'

function withoutMarks(text: string): boolean {
  return !text.includes(VIDEO_LIVE_FOOTAGE_MARK) && !hasVideoMissingMark(text)
}

/** 目标镜头序号（从 0 开始），至少一个且不重复 */
export const VideoMaterialShotIndexesSchema = z
  .array(z.int().nonnegative())
  .min(1)
  .max(VIDEO_MAX_SHOTS)
  .refine(items => new Set(items).size === items.length, '目标镜头不能重复')

/** 需求名称：生成后作为参考图名称与分镜资源名称 */
export const VideoMaterialNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(VIDEO_MAX_REFERENCE_NAME)
  .regex(/^[^\r\n\t]+$/)
  .refine(withoutMarks, MARK_MESSAGE)

export const VideoMaterialPurposeSchema = z
  .string()
  .trim()
  .min(1)
  .max(VIDEO_MAX_MATERIAL_PURPOSE)
  .regex(/^[^\r\n\t]+$/)
  .refine(withoutMarks, MARK_MESSAGE)

export const VideoMaterialPromptSchema = z
  .string()
  .trim()
  .min(1)
  .max(VIDEO_MAX_MATERIAL_PROMPT)
  .refine(withoutMarks, MARK_MESSAGE)

/** 素材图的一个版本：v1 为首次生成，之后为继续优化生成；只有已完成的版本可以采用 */
export const VideoMaterialVersionSchema = z.object({
  id: z.uuid(),
  needId: z.uuid(),
  version: z.int().min(1),
  /** 继续优化时的修改说明；v1 为空 */
  instruction: z.string().max(VIDEO_MAX_MATERIAL_INSTRUCTION).nullable(),
  /** 只会是 queued、generating、completed 或 failed */
  status: z.enum(VideoMaterialNeedStatus),
  /** 该版本图片地址；未完成时为 null */
  imageUrl: z.string().nullable(),
  error: z.string().nullable(),
  /** 是否为当前采用的版本：参考图与分镜绑定使用的就是这一版 */
  adopted: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type VideoMaterialVersion = z.infer<typeof VideoMaterialVersionSchema>

export const VideoMaterialNeedSchema = z.object({
  id: z.uuid(),
  generationId: z.uuid(),
  shotIndexes: VideoMaterialShotIndexesSchema,
  purpose: z.string(),
  prompt: z.string(),
  name: z.string(),
  origin: z.enum(VideoMaterialNeedOrigin),
  status: z.enum(VideoMaterialNeedStatus),
  /** 生成成功后加入的参考图 id；参考图被删除后仍保留原 id */
  imageId: z.uuid().nullable(),
  /** 参考图地址；未生成或参考图已删除时为 null */
  imageUrl: z.string().nullable(),
  error: z.string().nullable(),
  /** 完成时的补充说明，例如目标镜头已变化、未自动绑定 */
  note: z.string().nullable(),
  /** 已提交生成的次数 */
  attempt: z.int().nonnegative(),
  /** 已生成的各个版本，按版本号升序；未完成首次生成时为空 */
  versions: z.array(VideoMaterialVersionSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type VideoMaterialNeed = z.infer<typeof VideoMaterialNeedSchema>

/** 生成任务的素材需求清单，按创建顺序排列 */
export const VideoMaterialNeedSetSchema = z.object({
  generationId: z.uuid(),
  items: z.array(VideoMaterialNeedSchema),
  /** Agent 正在分析需求 */
  proposing: z.boolean(),
  /** 最近一次分析失败的原因 */
  proposalError: z.string().nullable(),
})
export type VideoMaterialNeedSet = z.infer<typeof VideoMaterialNeedSetSchema>

/** 请 Agent 按脚本分析需要的素材；可附补充说明 */
export const ProposeVideoMaterialNeedsRequestSchema = z
  .object({ note: z.string().trim().max(VIDEO_MAX_MATERIAL_NOTE).optional() })
  .prefault({})
export type ProposeVideoMaterialNeedsRequest = z.infer<
  typeof ProposeVideoMaterialNeedsRequestSchema
>

/** 一项待确认的需求；带 id 时修改已有的待确认或失败项，不带 id 时为手动新增 */
export const VideoMaterialNeedDraftSchema = z.object({
  id: z.uuid().optional(),
  shotIndexes: VideoMaterialShotIndexesSchema,
  purpose: VideoMaterialPurposeSchema,
  prompt: VideoMaterialPromptSchema,
  name: VideoMaterialNameSchema,
})
export type VideoMaterialNeedDraft = z.infer<typeof VideoMaterialNeedDraftSchema>

/** 保存待确认需求：整体替换全部待确认与失败项，未列出的会被删除 */
export const SaveVideoMaterialNeedsRequestSchema = z
  .object({ items: z.array(VideoMaterialNeedDraftSchema).max(VIDEO_MAX_MATERIAL_NEEDS) })
  .refine(
    ({ items }) => new Set(items.map(item => item.name)).size === items.length,
    '素材名称不能重复',
  )
  .refine(({ items }) => {
    const ids = items.flatMap(item => (item.id ? [item.id] : []))
    return new Set(ids).size === ids.length
  }, '同一项不能重复提交')
export type SaveVideoMaterialNeedsRequest = z.infer<typeof SaveVideoMaterialNeedsRequestSchema>

/** 确认生成：只能选择待确认或失败的项 */
export const GenerateVideoMaterialNeedsRequestSchema = z.object({
  ids: z
    .array(z.uuid())
    .min(1)
    .max(VIDEO_MAX_MATERIAL_NEEDS)
    .refine(ids => new Set(ids).size === ids.length, '同一项不能重复提交'),
})
export type GenerateVideoMaterialNeedsRequest = z.infer<
  typeof GenerateVideoMaterialNeedsRequestSchema
>

/** 继续优化：在当前采用的图上按修改说明生成一个新版本 */
export const RefineVideoMaterialNeedRequestSchema = z.object({
  instruction: z
    .string()
    .trim()
    .min(1)
    .max(VIDEO_MAX_MATERIAL_INSTRUCTION)
    .refine(withoutMarks, MARK_MESSAGE),
})
export type RefineVideoMaterialNeedRequest = z.infer<typeof RefineVideoMaterialNeedRequestSchema>

export const VideoMaterialNeedParamSchema = z.object({
  id: z.uuid(),
  needId: z.uuid(),
})
export type VideoMaterialNeedParam = z.infer<typeof VideoMaterialNeedParamSchema>

export const VideoMaterialVersionParamSchema = VideoMaterialNeedParamSchema.extend({
  versionId: z.uuid(),
})
export type VideoMaterialVersionParam = z.infer<typeof VideoMaterialVersionParamSchema>
