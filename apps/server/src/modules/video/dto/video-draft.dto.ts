/**
 * @file 视频草稿 DTO
 * @description 基于共享 schema 定义草稿保存、历史版本查询与恢复的校验和 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  RestoreVideoDraftRequestSchema,
  SaveVideoDraftRequestSchema,
  VideoDraftRevisionDetailSchema,
  VideoDraftRevisionListQuerySchema,
  VideoDraftRevisionParamSchema,
  VideoDraftRevisionSchema,
  pageResultSchema,
} from '@knowframe/shared'

export class SaveVideoDraftRequestDto extends createZodDto(SaveVideoDraftRequestSchema) {}

export class RestoreVideoDraftRequestDto extends createZodDto(RestoreVideoDraftRequestSchema) {}

export class VideoDraftRevisionListQueryDto extends createZodDto(
  VideoDraftRevisionListQuerySchema,
) {}

export class VideoDraftRevisionParamDto extends createZodDto(VideoDraftRevisionParamSchema) {}

export class VideoDraftRevisionPageDto extends createZodDto(
  pageResultSchema(VideoDraftRevisionSchema),
) {}

export class VideoDraftRevisionDetailDto extends createZodDto(VideoDraftRevisionDetailSchema) {}
