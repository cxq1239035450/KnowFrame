/**
 * @file 素材库 DTO
 * @description 基于共享 schema 生成素材库接口（列表、上传、详情、修改、读取图片）的查询参数、表单字段、请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  AssetListQuerySchema,
  AssetPageSchema,
  AssetSchema,
  SaveAssetResultSchema,
  UpdateAssetRequestSchema,
  UploadAssetRequestSchema,
} from '@knowframe/shared'

export class AssetDto extends createZodDto(AssetSchema) {}

export class AssetPageDto extends createZodDto(AssetPageSchema) {}

export class AssetListQueryDto extends createZodDto(AssetListQuerySchema) {}

export class UploadAssetRequestDto extends createZodDto(UploadAssetRequestSchema) {}

export class UpdateAssetRequestDto extends createZodDto(UpdateAssetRequestSchema) {}

export class SaveAssetResultDto extends createZodDto(SaveAssetResultSchema) {}
