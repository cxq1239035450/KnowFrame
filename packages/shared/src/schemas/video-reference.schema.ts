/**
 * @file 视频参考图 schema
 * @description 定义生成任务下人工上传、从素材库添加或由素材拓展 AI 生成的首帧图与参考图（列表、单张、名称、来源、上传表单字段、改名请求与路径参数）以及分镜资源的图片绑定；参考图与三视图设定图一起作为视频模型的参考，首帧图只用于第一段。不暴露存储路径。
 */
import { z } from 'zod'
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  VIDEO_MAX_REFERENCE_NAME,
} from '../constants/video-studio.constants'
import {
  VideoReferenceOrigin,
  VideoReferenceRole,
  VideoResourceKind,
} from '../enums/video-reference.enum'

/** 参考图名称；空字符串表示清除名称，只用于展示和关联时的默认资源名称 */
export const VideoReferenceImageNameSchema = z
  .string()
  .trim()
  .max(VIDEO_MAX_REFERENCE_NAME)
  .regex(/^[^\r\n\t]*$/)

export const VideoReferenceImageSchema = z.object({
  id: z.uuid(),
  generationId: z.uuid(),
  role: z.enum(VideoReferenceRole),
  /** 用户起的名称；未命名为 null，旧版接口不返回 */
  name: z.string().nullish(),
  /** 从素材库添加时为素材 id，上传的图片为 null，旧版接口不返回 */
  assetId: z.uuid().nullish(),
  /** 来源：上传、素材库或素材拓展 AI 生成；旧版接口不返回 */
  origin: z.enum(VideoReferenceOrigin).optional(),
  imageUrl: z.string(),
  createdAt: z.iso.datetime(),
})
export type VideoReferenceImage = z.infer<typeof VideoReferenceImageSchema>

/** 生成任务的首帧图与参考图（参考图按上传时间正序） */
export const VideoReferenceImageSetSchema = z.object({
  generationId: z.uuid(),
  firstFrame: VideoReferenceImageSchema.nullable(),
  references: z.array(VideoReferenceImageSchema),
})
export type VideoReferenceImageSet = z.infer<typeof VideoReferenceImageSetSchema>

/** 上传表单字段（图片作为文件字段 image 上传）；首帧图只保留一张，再次上传会替换 */
export const UploadVideoReferenceImageRequestSchema = z.object({
  role: z.enum(VideoReferenceRole),
  name: VideoReferenceImageNameSchema.optional(),
})
export type UploadVideoReferenceImageRequest = z.infer<
  typeof UploadVideoReferenceImageRequestSchema
>

/** 修改参考图名称，空字符串清除名称 */
export const RenameVideoReferenceImageRequestSchema = z.object({
  name: VideoReferenceImageNameSchema,
})
export type RenameVideoReferenceImageRequest = z.infer<
  typeof RenameVideoReferenceImageRequestSchema
>

export const VideoReferenceImageParamSchema = z.object({
  id: z.uuid(),
  imageId: z.uuid(),
})
export type VideoReferenceImageParam = z.infer<typeof VideoReferenceImageParamSchema>

/** 仅保存当前任务参考图的 ID，文件名供显示，不能作为文件路径或模型输入。 */
export const VideoShotResourceSchema = z
  .object({
    kind: z.enum(VideoResourceKind),
    name: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[^\r\n\t]+$/),
    imageId: z.uuid(),
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[^\\/\r\n]+$/)
      .optional(),
  })
  .strict()
export type VideoShotResource = z.infer<typeof VideoShotResourceSchema>

export const VideoShotResourcesSchema = z
  .array(VideoShotResourceSchema)
  .max(VIDEO_MAX_REFERENCE_IMAGES)
  .refine(
    items => new Set(items.map(item => item.name)).size === items.length,
    '同一分镜的资源名称不能重复',
  )
