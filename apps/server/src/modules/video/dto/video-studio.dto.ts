/**
 * @file 视频工作室 DTO
 * @description 基于共享 schema 生成视频工作室接口（生成任务、发布文案、成片、评分、运行信息）的请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  CreateVideoGenerationRequestSchema,
  PaginationQuerySchema,
  RegenerateVideoScriptRequestSchema,
  RenderVideoRequestSchema,
  UpdateVideoPublishCopyRequestSchema,
  UploadVideoRenderRequestSchema,
  UploadVideoRenderResultSchema,
  UpsertVideoRatingRequestSchema,
  UpsertVideoRatingResultSchema,
  VideoGenerationSchema,
  VideoRatingListQuerySchema,
  VideoRatingSchema,
  VideoRatingSummaryQuerySchema,
  VideoRatingSummarySchema,
  VideoRenderSchema,
  VideoStudioMetaSchema,
  pageResultSchema,
} from '@knowframe/shared'

export class VideoStudioPageQueryDto extends createZodDto(PaginationQuerySchema) {}

export class VideoStudioMetaDto extends createZodDto(VideoStudioMetaSchema) {}

export class CreateVideoGenerationRequestDto extends createZodDto(
  CreateVideoGenerationRequestSchema,
) {}

export class RegenerateVideoScriptRequestDto extends createZodDto(
  RegenerateVideoScriptRequestSchema,
) {}

export class RenderVideoRequestDto extends createZodDto(RenderVideoRequestSchema) {}

export class UpdateVideoPublishCopyRequestDto extends createZodDto(
  UpdateVideoPublishCopyRequestSchema,
) {}

export class VideoGenerationDto extends createZodDto(VideoGenerationSchema) {}

export class VideoGenerationPageDto extends createZodDto(pageResultSchema(VideoGenerationSchema)) {}

export class UploadVideoRenderRequestDto extends createZodDto(UploadVideoRenderRequestSchema) {}

export class UploadVideoRenderResultDto extends createZodDto(UploadVideoRenderResultSchema) {}

export class VideoRenderPageDto extends createZodDto(pageResultSchema(VideoRenderSchema)) {}

export class UpsertVideoRatingRequestDto extends createZodDto(UpsertVideoRatingRequestSchema) {}

export class UpsertVideoRatingResultDto extends createZodDto(UpsertVideoRatingResultSchema) {}

export class VideoRatingListQueryDto extends createZodDto(VideoRatingListQuerySchema) {}

export class VideoRatingPageDto extends createZodDto(pageResultSchema(VideoRatingSchema)) {}

export class VideoRatingSummaryQueryDto extends createZodDto(VideoRatingSummaryQuerySchema) {}

export class VideoRatingSummaryDto extends createZodDto(VideoRatingSummarySchema) {}
