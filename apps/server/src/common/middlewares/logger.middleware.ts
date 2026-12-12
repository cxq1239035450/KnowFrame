/**
 * @file 访问日志中间件
 * @description 请求结束时记录方法、路径、状态码、耗时与 requestId。
 */
import { Injectable, Logger, type NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP')

  use(req: Request, res: Response, next: NextFunction): void {
    const startedAt = Date.now()
    res.on('finish', () => {
      this.logger.log({
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
        requestId: req.requestId,
      })
    })
    next()
  }
}
