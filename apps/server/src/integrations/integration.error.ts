/**
 * @file 外部能力错误
 * @description 适配器把厂商 SDK 或 HTTP 错误统一转换为该类型，并标明是否可重试，供队列决定重试策略。
 */
export class IntegrationError extends Error {
  constructor(
    readonly capability: string,
    message: string,
    readonly retryable: boolean,
    options?: { cause?: unknown },
  ) {
    super(message, options)
    this.name = 'IntegrationError'
  }
}
