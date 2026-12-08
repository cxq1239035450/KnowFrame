/**
 * @file 外部能力错误
 * @description 适配器把厂商 SDK 或 HTTP 错误统一转换为该类型，并标明是否可重试，供队列决定重试策略；同时提供把底层网络错误（连接被拒、超时、域名无法解析等）转为可读原因的工具函数。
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

const NETWORK_ERROR_HINTS: Record<string, string> = {
  ECONNREFUSED: '连接被拒绝，服务可能未启动或端口不对',
  ECONNRESET: '连接被对方重置',
  ETIMEDOUT: '连接超时',
  UND_ERR_CONNECT_TIMEOUT: '连接超时',
  UND_ERR_SOCKET: '连接意外断开',
  EHOSTUNREACH: '主机不可达',
  ENETUNREACH: '网络不可达',
  ENOTFOUND: '域名无法解析',
  EAI_AGAIN: '域名解析失败',
}

function readField(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined
}

/**
 * 把 fetch 抛出的网络错误转为可读原因。Node 的 fetch 只给出笼统的 "fetch failed"，
 * 真正的错误码与地址在 cause（或 cause.errors[0]，多地址连接时）中。
 */
export function describeNetworkError(error: unknown): string {
  let cause = readField(error, 'cause') ?? error
  const nested = readField(cause, 'errors')
  if (typeof readField(cause, 'code') !== 'string' && Array.isArray(nested) && nested.length > 0) {
    cause = nested[0]
  }
  const code = readField(cause, 'code')
  if (typeof code === 'string') {
    const address = readField(cause, 'address')
    const port = readField(cause, 'port')
    const where =
      typeof address === 'string'
        ? ` ${address}${port === undefined ? '' : `:${String(port)}`}`
        : ''
    return `${NETWORK_ERROR_HINTS[code] ?? '网络错误'}（${code}${where}）`
  }
  return error instanceof Error ? error.message : String(error)
}
