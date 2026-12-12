/**
 * @file 视频参考图 DTO
 * @description 基于共享 schema 生成首帧图与参考图接口（查询、上传、删除、读取图片）的路径参数、表单字段与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  UploadVideoReferenceImageRequestSchema,
  VideoReferenceImageParamSchema,
  VideoReferenceImageSetSchema,
} from '@knowframe/shared'

export class VideoReferenceImageSetDto extends createZodDto(VideoReferenceImageSetSchema) {}

export class UploadVideoReferenceImageRequestDto extends createZodDto(
  UploadVideoReferenceImageRequestSchema,
) {}

export class VideoReferenceImageParamDto extends createZodDto(VideoReferenceImageParamSchema) {}
