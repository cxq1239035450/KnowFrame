/**
 * @file 全局异常过滤器
 * @description 把所有异常转换为统一错误响应 { code, errorCode, msg, data, details, requestId, timestamp, path }，并记录服务端错误日志。
 */
import { randomUUID } from 'crypto'
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import type { Request } from 'express'
import { ZodValidationException } from 'nestjs-zod'
import { type ApiErrorResponse, ErrorCode } from '@knowframe/shared'
import { IntegrationError } from '@integrations/integration.error'
import { BusinessException } from '@exceptions/business.exception'

type ResolvedError = Pick<ApiErrorResponse, 'code' | 'errorCode' | 'msg' | 'details'>

const STATUS_ERROR_CODES: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.VALIDATION_FAILED,
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
  [HttpStatus.CONFLICT]: ErrorCode.INVALID_STATE,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.TOO_MANY_REQUESTS,
}

@Catch()
export class AllExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionFilter.name)

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp()
    const request = ctx.getRequest<Request>()
    const resolved = resolveError(exception)
    const requestId = request.requestId ?? randomUUID()

    if (resolved.code >= 500) {
      this.logger.error(
        { msg: resolved.msg, requestId, path: request.url.split('?')[0]! },
        exception instanceof Error ? exception.stack : undefined,
      )
    }

    const body: ApiErrorResponse = {
      ...resolved,
      data: null,
      requestId,
      timestamp: new Date().toISOString(),
      path: request.url.split('?')[0]!,
    }
    this.adapterHost.httpAdapter.reply(ctx.getResponse(), body, resolved.code)
  }
}

export function resolveError(exception: unknown): ResolvedError {
  if (exception instanceof ZodValidationException) {
    return {
      code: HttpStatus.BAD_REQUEST,
      errorCode: ErrorCode.VALIDATION_FAILED,
      msg: '请求参数校验失败',
      details: exception.getZodError(),
    }
  }
  if (exception instanceof BusinessException) {
    return {
      code: exception.getStatus(),
      errorCode: exception.errorCode,
      msg: exception.message,
      details: exception.details,
    }
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus()
    return {
      code: status,
      errorCode:
        STATUS_ERROR_CODES[status] ??
        (status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.HTTP_ERROR),
      msg: exception.message,
    }
  }
  if (exception instanceof IntegrationError) {
    return {
      code: HttpStatus.BAD_GATEWAY,
      errorCode: ErrorCode.INTEGRATION_FAILED,
      msg: `外部能力 ${exception.capability} 调用失败`,
    }
  }
  return {
    code: HttpStatus.INTERNAL_SERVER_ERROR,
    errorCode: ErrorCode.INTERNAL_ERROR,
    msg: '服务器内部错误',
  }
}
