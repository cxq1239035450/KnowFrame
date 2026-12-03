/**
 * @file 知识库 DTO
 * @description 基于共享 schema 生成知识库接口的请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  KnowledgeEntrySchema,
  KnowledgeListQuerySchema,
  KnowledgeSearchHitSchema,
  KnowledgeSearchRequestSchema,
  KnowledgeVersionSchema,
  pageResultSchema,
} from '@knowframe/shared'

export class KnowledgeListQueryDto extends createZodDto(KnowledgeListQuerySchema) {}

export class KnowledgeSearchRequestDto extends createZodDto(KnowledgeSearchRequestSchema) {}

export class KnowledgeEntryPageDto extends createZodDto(pageResultSchema(KnowledgeEntrySchema)) {}

export class KnowledgeVersionDto extends createZodDto(KnowledgeVersionSchema) {}

export class KnowledgeSearchHitDto extends createZodDto(KnowledgeSearchHitSchema) {}
