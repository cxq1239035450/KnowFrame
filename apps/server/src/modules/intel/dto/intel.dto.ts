/**
 * @file 情报 DTO
 * @description 基于共享 schema 生成情报接口的请求与响应 DTO。
 */
import { createZodDto } from 'nestjs-zod'
import { IntelItemSchema, IntelListQuerySchema, pageResultSchema } from '@knowframe/shared'

export class IntelListQueryDto extends createZodDto(IntelListQuerySchema) {}

export class IntelItemPageDto extends createZodDto(pageResultSchema(IntelItemSchema)) {}
