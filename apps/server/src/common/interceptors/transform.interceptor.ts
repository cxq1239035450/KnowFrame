/**
 * @file 统一响应拦截器
 * @description 把控制器返回值包裹为 { code, msg, data, requestId }；文件流原样返回。
 */
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common'
import type { Request } from 'express'
import { type Observable, map } from 'rxjs'
import { type ApiSuccessResponse, SUCCESS_CODE } from '@knowframe/shared'

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<T, ApiSuccessResponse<T> | StreamableFile> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiSuccessResponse<T> | StreamableFile> {
    const request = context.switchToHttp().getRequest<Request>()
    return next.handle().pipe(
      map(data =>
        data instanceof StreamableFile
          ? data
          : { code: SUCCESS_CODE, msg: '请求成功', data: data ?? (null as T), requestId: request.requestId ?? '' },
      ),
    )
  }
}
