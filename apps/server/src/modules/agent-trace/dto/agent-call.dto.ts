/**
 * @file Agent 调用查询 DTO
 * @description 使用共享契约进行请求校验并生成只读接口的 Swagger 模型。
 */
import { createZodDto } from 'nestjs-zod'
import { AgentCallDetailSchema, AgentCallPageSchema, AgentCallQuerySchema } from '@knowframe/shared'

export class AgentCallQueryDto extends createZodDto(AgentCallQuerySchema) {}
export class AgentCallPageDto extends createZodDto(AgentCallPageSchema) {}
export class AgentCallDetailDto extends createZodDto(AgentCallDetailSchema) {}
