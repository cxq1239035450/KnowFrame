/**
 * @file 视频参考图 DTO
 * @description 基于共享 schema 生成首帧图与参考图接口（查询、上传、从素材库添加、改名、删除、存入素材库、读取图片）的路径参数、表单字段、请求与响应 DTO，用于参数校验与 OpenAPI 文档。三视图存入素材库也复用这里的请求与结果 DTO。
 */
import { createZodDto } from 'nestjs-zod'
import {
  AttachAssetReferenceRequestSchema,
  RenameVideoReferenceImageRequestSchema,
  SaveAssetResultSchema,
  SaveToAssetLibraryRequestSchema,
  UploadVideoReferenceImageRequestSchema,
  VideoReferenceImageParamSchema,
  VideoReferenceImageSetSchema,
} from '@knowframe/shared'

export class VideoReferenceImageSetDto extends createZodDto(VideoReferenceImageSetSchema) {}

export class UploadVideoReferenceImageRequestDto extends createZodDto(
  UploadVideoReferenceImageRequestSchema,
) {}

export class RenameVideoReferenceImageRequestDto extends createZodDto(
  RenameVideoReferenceImageRequestSchema,
) {}

export class VideoReferenceImageParamDto extends createZodDto(VideoReferenceImageParamSchema) {}

export class AttachAssetReferenceRequestDto extends createZodDto(
  AttachAssetReferenceRequestSchema,
) {}

export class SaveToAssetLibraryRequestDto extends createZodDto(SaveToAssetLibraryRequestSchema) {}

export class SaveAssetResultDto extends createZodDto(SaveAssetResultSchema) {}
