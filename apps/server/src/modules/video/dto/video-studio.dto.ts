/**
 * @file 视频工作室 DTO
 * @description 基于共享 schema 定义生成任务、定向优化、生成前预检、审核、发布、成片与运行信息的校验和 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  ComposeVideoRequestSchema,
  CreateVideoGenerationRequestSchema,
  PaginationQuerySchema,
  ProductionCheckRequestSchema,
  ProductionCheckResultSchema,
  ProductionReviewRequestSchema,
  RegenerateVideoScriptRequestSchema,
  RenderVideoRequestSchema,
  UpdateVideoPublishCopyRequestSchema,
  UploadVideoRenderRequestSchema,
  UploadVideoRenderResultSchema,
  UpsertVideoRatingRequestSchema,
  UpsertVideoRatingResultSchema,
  VideoGenerationListQuerySchema,
  VideoGenerationSchema,
  VideoClipPlanSchema,
  VideoRatingListQuerySchema,
  VideoRatingSchema,
  VideoRatingSummaryQuerySchema,
  VideoRatingSummarySchema,
  VideoRenderSchema,
  VideoRevisionRequestSchema,
  VideoStudioMetaSchema,
  pageResultSchema,
} from '@knowframe/shared'

export class VideoGenerationListQueryDto extends createZodDto(VideoGenerationListQuerySchema) {}

export class VideoStudioPageQueryDto extends createZodDto(PaginationQuerySchema) {}

export class VideoStudioMetaDto extends createZodDto(VideoStudioMetaSchema) {}

export class CreateVideoGenerationRequestDto extends createZodDto(
  CreateVideoGenerationRequestSchema,
) {}

export class RegenerateVideoScriptRequestDto extends createZodDto(
  RegenerateVideoScriptRequestSchema,
) {}

export class ComposeVideoRequestDto extends createZodDto(ComposeVideoRequestSchema) {}

export class RenderVideoRequestDto extends createZodDto(RenderVideoRequestSchema) {}

export class VideoClipPlanDto extends createZodDto(VideoClipPlanSchema) {}

export class ProductionReviewRequestDto extends createZodDto(ProductionReviewRequestSchema) {}

export class ProductionCheckRequestDto extends createZodDto(ProductionCheckRequestSchema) {}

export class ProductionCheckResultDto extends createZodDto(ProductionCheckResultSchema) {}

export class VideoRevisionRequestDto extends createZodDto(VideoRevisionRequestSchema) {}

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
