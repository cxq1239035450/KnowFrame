/**
 * @file 镜头素材响应 schema
 * @description 定义生成前的只读计划、生成片段覆盖的分镜范围、素材进度与预览；不暴露工作流内部节点、厂商凭据或素材存储路径。
 */
import { z } from 'zod'
import { VIDEO_MAX_SHOTS } from '../constants/video-studio.constants'
import {
  VideoClipPlanAction,
  WHOLE_VIDEO_SHOT_INDEX,
  VideoClipModel,
  VideoClipResolution,
  VideoClipStatus,
} from '../enums/video-clip.enum'

const shotRange = {
  /** 首镜的零起下标。整段模式使用 -1。 */
  shotIndex: z.int().min(WHOLE_VIDEO_SHOT_INDEX),
  /** 仅合并多镜时提供，包含该下标对应的末镜。 */
  shotEndIndex: z
    .int()
    .min(1)
    .max(VIDEO_MAX_SHOTS - 1)
    .optional(),
}

function validShotRange(item: { shotIndex: number; shotEndIndex?: number }): boolean {
  return (
    item.shotEndIndex === undefined || (item.shotIndex >= 0 && item.shotEndIndex > item.shotIndex)
  )
}

export const VideoClipPlanItemSchema = z
  .object({
    ...shotRange,
    durationSec: z.number().positive(),
    action: z.enum(VideoClipPlanAction),
    clipId: z.uuid().nullable(),
  })
  .refine(validShotRange, '分镜范围无效')
  .refine(
    item => item.action === VideoClipPlanAction.CREATE || item.clipId !== null,
    '已存在的素材必须提供编号',
  )
export type VideoClipPlanItem = z.infer<typeof VideoClipPlanItemSchema>

export const VideoClipPlanSchema = z
  .object({
    /** 本企业单次提交允许新增的计费秒数，包含重做，复用不计。 */
    maxNewSeconds: z.int().nonnegative().optional(),
    items: z.array(VideoClipPlanItemSchema).min(1),
  })
  .refine(plan => {
    const seen = new Set<number>()
    for (const { shotIndex, shotEndIndex } of plan.items) {
      if (shotIndex === WHOLE_VIDEO_SHOT_INDEX) return plan.items.length === 1
      for (let i = shotIndex; i <= (shotEndIndex ?? shotIndex); i++) {
        if (seen.has(i)) return false
        seen.add(i)
      }
    }
    return true
  }, '生成片段覆盖的分镜不能重复')
export type VideoClipPlan = z.infer<typeof VideoClipPlanSchema>

export const VideoClipSchema = z
  .object({
    id: z.uuid(),
    generationId: z.uuid(),
    previousClipId: z.uuid().optional(),
    updatedAt: z.iso.datetime().optional(),
    ...shotRange,
    status: z.enum(VideoClipStatus),
    workflowVersion: z.string(),
    durationSec: z.number().positive(),
    /** 生成该素材使用的画质与模型；模拟引擎的素材为 null */
    resolution: z.enum(VideoClipResolution).nullable().optional(),
    model: z.enum(VideoClipModel).nullable().optional(),
    /** 素材是否带 HappyWan 生成的原生声音 */
    audio: z.boolean(),
    error: z.string().nullable(),
    mediaUrl: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .refine(validShotRange, '分镜范围无效')
export type VideoClip = z.infer<typeof VideoClipSchema>
export const VideoClipListSchema = z.array(VideoClipSchema)
