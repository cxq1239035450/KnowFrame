/**
 * @file 知识库 DTO
 * @description 基于共享 schema 生成知识条目、图谱与入库审批接口的请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  DecideKnowledgeCandidateRequestSchema,
  KnowledgeCandidateListQuerySchema,
  KnowledgeCandidateSchema,
  KnowledgeCandidateStatsSchema,
  KnowledgeEntrySchema,
  KnowledgeGraphQuerySchema,
  KnowledgeGraphSchema,
  KnowledgeListQuerySchema,
  KnowledgeSearchHitSchema,
  KnowledgeSearchRequestSchema,
  KnowledgeVersionSchema,
  pageResultSchema,
} from '@knowframe/shared'

export class KnowledgeListQueryDto extends createZodDto(KnowledgeListQuerySchema) {}

export class KnowledgeGraphQueryDto extends createZodDto(KnowledgeGraphQuerySchema) {}

export class KnowledgeGraphDto extends createZodDto(KnowledgeGraphSchema) {}

export class KnowledgeSearchRequestDto extends createZodDto(KnowledgeSearchRequestSchema) {}

export class KnowledgeEntryPageDto extends createZodDto(pageResultSchema(KnowledgeEntrySchema)) {}

export class KnowledgeVersionDto extends createZodDto(KnowledgeVersionSchema) {}

export class KnowledgeSearchHitDto extends createZodDto(KnowledgeSearchHitSchema) {}

export class KnowledgeCandidateListQueryDto extends createZodDto(
  KnowledgeCandidateListQuerySchema,
) {}

export class KnowledgeCandidateDto extends createZodDto(KnowledgeCandidateSchema) {}

export class KnowledgeCandidatePageDto extends createZodDto(
  pageResultSchema(KnowledgeCandidateSchema),
) {}

export class KnowledgeCandidateStatsDto extends createZodDto(KnowledgeCandidateStatsSchema) {}

export class DecideKnowledgeCandidateRequestDto extends createZodDto(
  DecideKnowledgeCandidateRequestSchema,
) {}
