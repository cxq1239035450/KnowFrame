/**
 * @file 通用路径参数 DTO
 * @description 校验 uuid 格式的 :id 路径参数。
 */
import { createZodDto } from 'nestjs-zod'
import { IdParamSchema } from '@knowframe/shared'

export class IdParamDto extends createZodDto(IdParamSchema) {}
