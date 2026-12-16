/**
 * @file 视频草稿与历史版本 schema
 * @description 定义生成任务草稿（脚本、分镜、提示词与镜头生成设置）的快照结构、历史版本列表与详情，以及手动保存（可标注为应用创作助手提案）与恢复历史版本的请求。草稿版本号 draftRevision 与队列轮次 attempt 相互独立：保存草稿不推进 attempt，也不投递任何任务。
 */
import { z } from 'zod'
import { VIDEO_DRAFT_SUMMARY_MAX } from '../constants/video-draft.constants'
import {
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipResolution,
  VideoClipSplitMode,
} from '../enums/video-clip.enum'
import { VideoDraftSource } from '../enums/video-draft.enum'
import { PaginationQuerySchema } from './common.schema'
import { ProductionReviewRequestSchema, VideoShotSchema } from './video-studio.schema'

/** 一个草稿版本的完整内容 */
export const VideoDraftSnapshotSchema = z.object({
  title: z.string().nullable(),
  script: z.string().nullable(),
  shots: z.array(VideoShotSchema),
  videoPrompt: z.string().nullable(),
  negativePrompt: z.string().nullable(),
  clipAudio: z.boolean(),
  captionsEnabled: z.boolean(),
  clipResolution: z.enum(VideoClipResolution).nullable(),
  clipModel: z.enum(VideoClipModel).nullable(),
  clipSplitMode: z.enum(VideoClipSplitMode),
  clipGuideMode: z.enum(VideoClipGuideMode),
})
export type VideoDraftSnapshot = z.infer<typeof VideoDraftSnapshotSchema>

/** 历史版本列表项，不含快照 */
export const VideoDraftRevisionSchema = z.object({
  revision: z.number().int().min(0),
  source: z.enum(VideoDraftSource),
  summary: z.string().max(VIDEO_DRAFT_SUMMARY_MAX),
  createdAt: z.iso.datetime(),
})
export type VideoDraftRevision = z.infer<typeof VideoDraftRevisionSchema>

/** 历史版本详情，用于对比与恢复 */
export const VideoDraftRevisionDetailSchema = VideoDraftRevisionSchema.extend({
  snapshot: VideoDraftSnapshotSchema,
})
export type VideoDraftRevisionDetail = z.infer<typeof VideoDraftRevisionDetailSchema>

export const VideoDraftRevisionListQuerySchema = PaginationQuerySchema
export type VideoDraftRevisionListQuery = z.infer<typeof VideoDraftRevisionListQuerySchema>

/** 历史版本号路径参数 */
export const VideoDraftRevisionParamSchema = z.object({
  id: z.uuid(),
  revision: z.coerce.number().int().min(0),
})
export type VideoDraftRevisionParam = z.infer<typeof VideoDraftRevisionParamSchema>

/** 保存草稿可以标注的来源：页面手动保存，或应用创作助手的修改提案 */
export const SAVE_VIDEO_DRAFT_SOURCES = [VideoDraftSource.MANUAL, VideoDraftSource.COPILOT] as const

/** 手动保存草稿：字段同生成前审核，另需当前草稿版本号，版本不符时拒绝以免覆盖他人的修改 */
export const SaveVideoDraftRequestSchema = ProductionReviewRequestSchema.extend({
  draftRevision: z.number().int().min(0),
  /** 历史版本中记录的来源，默认 manual */
  source: z.enum(SAVE_VIDEO_DRAFT_SOURCES).optional(),
}).strict()
export type SaveVideoDraftRequest = z.infer<typeof SaveVideoDraftRequestSchema>

/** 把某个历史版本复制为新的当前版本；需要当前轮次与草稿版本号 */
export const RestoreVideoDraftRequestSchema = z
  .object({
    attempt: z.number().int().min(0),
    draftRevision: z.number().int().min(0),
  })
  .strict()
export type RestoreVideoDraftRequest = z.infer<typeof RestoreVideoDraftRequestSchema>
