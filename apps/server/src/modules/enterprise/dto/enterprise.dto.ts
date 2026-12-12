/**
 * @file 企业画像 DTO
 * @description 基于共享 schema 生成企业画像列表、新建、编辑、重新生成与详情接口的请求和响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  CreateEnterpriseProfileRequestSchema,
  EnterpriseProfileListQuerySchema,
  EnterpriseProfileSchema,
  pageResultSchema,
  RegenerateEnterpriseProfileRequestSchema,
  UpdateEnterpriseProfileRequestSchema,
} from '@knowframe/shared'

export class EnterpriseProfileListQueryDto extends createZodDto(EnterpriseProfileListQuerySchema) {}

export class CreateEnterpriseProfileRequestDto extends createZodDto(
  CreateEnterpriseProfileRequestSchema,
) {}

export class UpdateEnterpriseProfileRequestDto extends createZodDto(
  UpdateEnterpriseProfileRequestSchema,
) {}

export class RegenerateEnterpriseProfileRequestDto extends createZodDto(
  RegenerateEnterpriseProfileRequestSchema,
) {}

export class EnterpriseProfileDto extends createZodDto(EnterpriseProfileSchema) {}

export class EnterpriseProfilePageDto extends createZodDto(
  pageResultSchema(EnterpriseProfileSchema),
) {}
