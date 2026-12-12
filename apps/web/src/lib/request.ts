/**
 * @file 统一请求客户端
 * @description 在当前工作空间内封装 fetch：拼接 /api/v1 前缀与查询参数，JSON 与 FormData（文件上传）两种请求体，解包 { code, msg, data } 响应，用 Zod 校验返回数据，错误统一抛出 ApiError。
 */
import { ApiErrorResponseSchema, ErrorCode, SUCCESS_CODE } from '@knowframe/shared'
import type { z } from 'zod'
import {
  changeWorkspaceAccess,
  clearWorkspaceAccess,
  currentWorkspaceId,
  workspaceHeaders,
} from './workspace'

export const API_BASE = '/api/v1'

export type QueryParams = Record<string, string | number | boolean | null | undefined>

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface RequestOptions<S extends z.ZodType> {
  method?: HttpMethod
  query?: QueryParams
  /** 普通对象按 JSON 发送；FormData 原样发送，由浏览器生成 multipart 边界 */
  body?: unknown
  /** 响应 data 的 schema，校验失败视为接口契约错误 */
  schema: S
  signal?: AbortSignal
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errorCode: string,
    readonly requestId?: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export function buildUrl(path: string, query?: QueryParams): string {
  const search = new URLSearchParams()
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  })
  const qs = search.toString()
  return `${API_BASE}${path}${qs ? `?${qs}` : ''}`
}

/** 构造 fetch 参数；FormData 不能手动设置 Content-Type，否则缺少 boundary 导致服务端无法解析 */
export function buildRequestInit(
  method: HttpMethod,
  body: unknown,
  signal?: AbortSignal,
): RequestInit {
  if (body === undefined) return { method, signal }
  if (body instanceof FormData) return { method, signal, body }
  return {
    method,
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}

/** 把响应体解析为 data；与 fetch 解耦，便于单测 */
export function parseResponse<S extends z.ZodType>(
  status: number,
  payload: unknown,
  schema: S,
): z.infer<S> {
  const body =
    typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : null
  const isSuccess = status >= 200 && status < 300 && body?.code === SUCCESS_CODE

  if (!isSuccess || !body) {
    const error = ApiErrorResponseSchema.safeParse(payload)
    if (error.success) {
      const { msg, code, errorCode, requestId, details } = error.data
      throw new ApiError(msg, code, errorCode, requestId, details)
    }
    throw new ApiError(`请求失败（HTTP ${status}）`, status, ErrorCode.INTERNAL_ERROR)
  }

  const data = schema.safeParse(body.data)
  if (!data.success) {
    throw new ApiError(
      '响应数据格式与接口约定不一致',
      status,
      ErrorCode.INTERNAL_ERROR,
      undefined,
      data.error.issues,
    )
  }
  return data.data
}

export async function request<S extends z.ZodType>(
  path: string,
  options: RequestOptions<S>,
): Promise<z.infer<S>> {
  const { method = 'GET', query, body, schema, signal } = options
  const init = buildRequestInit(method, body, signal)
  init.cache = 'no-store'
  init.headers = { ...init.headers, ...workspaceHeaders(path, method) }
  let response: Response
  try {
    response = await fetch(buildUrl(path, query), init)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('无法连接服务器', 0, ErrorCode.INTERNAL_ERROR)
  }
  if (response.status === 401) {
    if (path === '/workspaces' && !currentWorkspaceId()) clearWorkspaceAccess()
    else changeWorkspaceAccess()
  }
  const payload: unknown = await response.json().catch(() => null)
  return parseResponse(response.status, payload, schema)
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return '未知错误'
}
