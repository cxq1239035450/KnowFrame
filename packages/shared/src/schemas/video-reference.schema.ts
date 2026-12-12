/**
 * @file 视频参考图 schema
 * @description 定义生成任务下人工上传的首帧图与参考图（列表、单张、上传表单字段与路径参数）；参考图与三视图设定图一起作为视频模型的参考，首帧图只用于第一段。不暴露存储路径。
 */
import { z } from 'zod'
import { VideoReferenceRole } from '../enums/video-reference.enum'

export const VideoReferenceImageSchema = z.object({
  id: z.uuid(),
  generationId: z.uuid(),
  role: z.enum(VideoReferenceRole),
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
})
export type UploadVideoReferenceImageRequest = z.infer<
  typeof UploadVideoReferenceImageRequestSchema
>

export const VideoReferenceImageParamSchema = z.object({
  id: z.uuid(),
  imageId: z.uuid(),
})
export type VideoReferenceImageParam = z.infer<typeof VideoReferenceImageParamSchema>
