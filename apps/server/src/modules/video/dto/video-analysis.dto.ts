/**
 * @file 视频分析 DTO
 * @description 基于共享 schema 生成视频分析接口（上传创建、按链接创建、列表查询、详情与分页）的请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  CreateVideoAnalysisLinkRequestSchema,
  CreateVideoAnalysisRequestSchema,
  pageResultSchema,
  VideoAnalysisListQuerySchema,
  VideoAnalysisSchema,
} from '@knowframe/shared'

export class CreateVideoAnalysisRequestDto extends createZodDto(CreateVideoAnalysisRequestSchema) {}

export class CreateVideoAnalysisLinkRequestDto extends createZodDto(
  CreateVideoAnalysisLinkRequestSchema,
) {}

export class VideoAnalysisListQueryDto extends createZodDto(VideoAnalysisListQuerySchema) {}

export class VideoAnalysisDto extends createZodDto(VideoAnalysisSchema) {}

export class VideoAnalysisPageDto extends createZodDto(pageResultSchema(VideoAnalysisSchema)) {}
