/**
 * @file 产品三视图设定图 DTO
 * @description 基于共享 schema 生成三视图设定图接口（查询、生成、上传替换、切换版本、确认、读取图片）的路径参数、请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import {
  ConfirmProductViewsRequestSchema,
  GenerateProductViewsRequestSchema,
  ProductViewItemParamSchema,
  ProductViewSetSchema,
  SelectProductViewRequestSchema,
} from '@knowframe/shared'

export class ProductViewSetDto extends createZodDto(ProductViewSetSchema) {}

export class GenerateProductViewsRequestDto extends createZodDto(
  GenerateProductViewsRequestSchema,
) {}

export class SelectProductViewRequestDto extends createZodDto(SelectProductViewRequestSchema) {}

export class ConfirmProductViewsRequestDto extends createZodDto(ConfirmProductViewsRequestSchema) {}

export class ProductViewItemParamDto extends createZodDto(ProductViewItemParamSchema) {}
