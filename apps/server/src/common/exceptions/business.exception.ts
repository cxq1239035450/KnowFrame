/**
 * @file 业务异常
 * @description 携带稳定业务错误码的异常类型，由全局异常过滤器转换为统一错误响应。
 */
import { HttpException, HttpStatus } from '@nestjs/common'
import { ErrorCode } from '@knowframe/shared'

export class BusinessException extends HttpException {
  constructor(
    readonly errorCode: ErrorCode,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details?: unknown,
  ) {
    super(message, status)
  }

  static notFound(resource: string, id: string): BusinessException {
    return new BusinessException(ErrorCode.NOT_FOUND, `${resource}不存在：${id}`, HttpStatus.NOT_FOUND)
  }

  static invalidState(message: string): BusinessException {
    return new BusinessException(ErrorCode.INVALID_STATE, message, HttpStatus.CONFLICT)
  }
}
