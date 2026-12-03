/**
 * @file 通用 schema
 * @description 定义分页参数、分页结果、统一成功/错误响应等跨业务域的数据结构。
 */
import { z } from 'zod'

/** 成功响应的 code 值 */
export const SUCCESS_CODE = 200

/** 分页查询参数，query 中的字符串会被转换为数字 */
export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>

/** 构造分页结果 schema */
export const pageResultSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
export type PageResult<T> = {
  items: T[]
  total: number
  page: number
  pageSize: number
}

/** uuid 路径参数 */
export const IdParamSchema = z.object({ id: z.uuid() })
export type IdParam = z.infer<typeof IdParamSchema>

/** 统一成功响应 */
export type ApiSuccessResponse<T> = {
  code: typeof SUCCESS_CODE
  msg: string
  data: T
  requestId: string
}

/** 统一错误响应 */
export const ApiErrorResponseSchema = z.object({
  /** HTTP 状态码 */
  code: z.number().int(),
  /** 稳定的业务错误码，见 ErrorCode */
  errorCode: z.string(),
  msg: z.string(),
  data: z.null(),
  details: z.unknown().optional(),
  requestId: z.string(),
  timestamp: z.iso.datetime(),
  path: z.string(),
})
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>
