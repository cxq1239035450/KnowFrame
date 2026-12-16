/**
 * @file 业务错误码
 * @description 定义接口错误响应中稳定不变的 errorCode，前端与外部 Agent 依据它做分支处理。
 */

export const ErrorCode = {
  /** 工作空间访问密钥缺失或无效 */
  WORKSPACE_KEY_INVALID: 'WORKSPACE_KEY_INVALID',
  /** 工作空间访问受限 */
  WORKSPACE_ACCESS_DENIED: 'WORKSPACE_ACCESS_DENIED',
  /** 请求参数校验失败 */
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  /** 资源不存在 */
  NOT_FOUND: 'NOT_FOUND',
  /** 当前状态不允许该操作 */
  INVALID_STATE: 'INVALID_STATE',
  /** 草稿在提交前已被其他页面或系统更新（如素材自动绑定），需要刷新或确认覆盖 */
  DRAFT_REVISION_CONFLICT: 'DRAFT_REVISION_CONFLICT',
  /** 产品三视图尚未人工确认，不能生成视频 */
  PRODUCT_VIEWS_NOT_CONFIRMED: 'PRODUCT_VIEWS_NOT_CONFIRMED',
  /** 生成前审核结论不是通过，需要用户明确确认后才能继续生成 */
  PRODUCTION_REVIEW_NOT_PASSED: 'PRODUCTION_REVIEW_NOT_PASSED',
  /** 请求过于频繁 */
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  /** 其他 4xx HTTP 错误 */
  HTTP_ERROR: 'HTTP_ERROR',
  /** 外部能力调用失败 */
  INTEGRATION_FAILED: 'INTEGRATION_FAILED',
  /** 未分类的服务端错误 */
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode]
