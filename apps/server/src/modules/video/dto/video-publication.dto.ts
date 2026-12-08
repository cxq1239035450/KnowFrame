/**
 * @file 视频发布 DTO
 * @description 基于共享 schema 生成成片发布接口（提交发布、列表与汇总查询、详情、趋势、同步数据）的请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  CreateVideoPublicationsRequestSchema,
  CreateVideoPublicationsResultSchema,
  pageResultSchema,
  SyncVideoPublicationMetricsRequestSchema,
  SyncVideoPublicationMetricsResultSchema,
  VideoPublicationListQuerySchema,
  VideoPublicationSchema,
  VideoPublicationStatsQuerySchema,
  VideoPublicationStatsSchema,
  VideoPublicationTrendSchema,
} from '@knowframe/shared'

export class CreateVideoPublicationsRequestDto extends createZodDto(
  CreateVideoPublicationsRequestSchema,
) {}

export class CreateVideoPublicationsResultDto extends createZodDto(
  CreateVideoPublicationsResultSchema,
) {}

export class VideoPublicationListQueryDto extends createZodDto(VideoPublicationListQuerySchema) {}

export class VideoPublicationStatsQueryDto extends createZodDto(VideoPublicationStatsQuerySchema) {}

export class VideoPublicationDto extends createZodDto(VideoPublicationSchema) {}

export class VideoPublicationPageDto extends createZodDto(
  pageResultSchema(VideoPublicationSchema),
) {}

export class VideoPublicationStatsDto extends createZodDto(VideoPublicationStatsSchema) {}

export class VideoPublicationTrendDto extends createZodDto(VideoPublicationTrendSchema) {}

export class SyncVideoPublicationMetricsRequestDto extends createZodDto(
  SyncVideoPublicationMetricsRequestSchema,
) {}

export class SyncVideoPublicationMetricsResultDto extends createZodDto(
  SyncVideoPublicationMetricsResultSchema,
) {}
