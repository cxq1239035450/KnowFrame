/**
 * @file 上传临时文件清理拦截器
 * @description 与磁盘存储的 FileInterceptor 搭配使用（放在其后）：请求处理结束后无论成功、参数校验失败还是业务异常，都删除 multer 写入的临时文件，再把结果或错误交还给框架。删除失败只记录日志，不影响响应。
 */
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common'
import { rm } from 'fs/promises'
import { catchError, concatMap, type Observable } from 'rxjs'
import { z } from 'zod'

const UploadedFileSchema = z.object({ path: z.string().min(1) })
const UploadRequestSchema = z.object({
  file: z.unknown().optional(),
  files: z.unknown().optional(),
})

const logger = new Logger('UploadCleanupInterceptor')

/** 收集 req.file 与 req.files（数组或按字段分组）中的临时文件路径 */
export function uploadedFilePaths(request: unknown): string[] {
  const parsed = UploadRequestSchema.safeParse(request)
  if (!parsed.success) return []
  const { file, files } = parsed.data
  const candidates: unknown[] = [file]
  if (Array.isArray(files)) candidates.push(...files)
  else if (files && typeof files === 'object') {
    for (const group of Object.values(files)) if (Array.isArray(group)) candidates.push(...group)
  }
  return candidates.flatMap(item => {
    const result = UploadedFileSchema.safeParse(item)
    return result.success ? [result.data.path] : []
  })
}

export async function removeUploadedFiles(request: unknown): Promise<void> {
  await Promise.all(
    uploadedFilePaths(request).map(path =>
      rm(path, { force: true }).catch((error: unknown) =>
        logger.warn({
          msg: '删除上传临时文件失败',
          error: error instanceof Error ? error.message : String(error),
        }),
      ),
    ),
  )
}

@Injectable()
export class UploadCleanupInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<unknown>()
    return next.handle().pipe(
      concatMap(async (value: unknown) => {
        await removeUploadedFiles(request)
        return value
      }),
      catchError(async (error: unknown) => {
        await removeUploadedFiles(request)
        throw error
      }),
    )
  }
}
