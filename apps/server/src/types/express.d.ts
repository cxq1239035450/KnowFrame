/**
 * @file Express 类型扩展
 * @description 为 Request 增加 requestId 字段，由 RequestIdMiddleware 写入。
 */
declare global {
  namespace Express {
    interface Request {
      requestId?: string
    }
  }
}

export {}
