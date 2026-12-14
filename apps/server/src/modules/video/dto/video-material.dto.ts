/**
 * @file 素材拓展 DTO
 * @description 基于共享 schema 生成素材拓展接口（查询清单、请 Agent 分析、保存待确认需求、确认生成、删除一项、继续优化、采用与删除版本）的路径参数、请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  GenerateVideoMaterialNeedsRequestSchema,
  ProposeVideoMaterialNeedsRequestSchema,
  RefineVideoMaterialNeedRequestSchema,
  SaveVideoMaterialNeedsRequestSchema,
  VideoMaterialNeedParamSchema,
  VideoMaterialNeedSetSchema,
  VideoMaterialVersionParamSchema,
} from '@knowframe/shared'

export class VideoMaterialNeedSetDto extends createZodDto(VideoMaterialNeedSetSchema) {}

export class ProposeVideoMaterialNeedsRequestDto extends createZodDto(
  ProposeVideoMaterialNeedsRequestSchema,
) {}

export class SaveVideoMaterialNeedsRequestDto extends createZodDto(
  SaveVideoMaterialNeedsRequestSchema,
) {}

export class GenerateVideoMaterialNeedsRequestDto extends createZodDto(
  GenerateVideoMaterialNeedsRequestSchema,
) {}

export class VideoMaterialNeedParamDto extends createZodDto(VideoMaterialNeedParamSchema) {}

export class RefineVideoMaterialNeedRequestDto extends createZodDto(
  RefineVideoMaterialNeedRequestSchema,
) {}

export class VideoMaterialVersionParamDto extends createZodDto(VideoMaterialVersionParamSchema) {}
