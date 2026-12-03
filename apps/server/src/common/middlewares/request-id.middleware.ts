/**
 * @file 请求 id 中间件
 * @description 为每个请求生成或沿用 x-request-id，写入 request 与响应头，用于日志串联与问题排查。
 */
import { randomUUID } from 'crypto'
import { Injectable, type NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'
import { REQUEST_ID_HEADER } from '@configs/app.constants'

const VALID_REQUEST_ID = /^[\w-]{8,128}$/

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.header(REQUEST_ID_HEADER)
    const requestId = incoming && VALID_REQUEST_ID.test(incoming) ? incoming : randomUUID()
    req.requestId = requestId
    res.setHeader(REQUEST_ID_HEADER, requestId)
    next()
  }
}
