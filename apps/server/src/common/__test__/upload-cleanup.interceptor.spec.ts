/**
 * @file 上传临时文件清理拦截器测试
 * @description 验证请求处理成功或失败后都会删除 multer 写入的临时文件（单文件与多文件），并原样返回结果或错误；临时文件已不存在时不报错。
 */
import { existsSync } from 'fs'
import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import type { CallHandler, ExecutionContext } from '@nestjs/common'
import { lastValueFrom, of, throwError } from 'rxjs'
import {
  UploadCleanupInterceptor,
  uploadedFilePaths,
} from '../interceptors/upload-cleanup.interceptor'

const contextOf = (request: unknown): ExecutionContext =>
  ({ switchToHttp: () => ({ getRequest: () => request }) }) as unknown as ExecutionContext

describe('UploadCleanupInterceptor', () => {
  let dir: string
  const interceptor = new UploadCleanupInterceptor()

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'knowframe-upload-cleanup-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  const tempFile = async (name: string): Promise<string> => {
    const path = join(dir, name)
    await writeFile(path, 'video')
    return path
  }

  it('处理成功后删除临时文件并返回结果', async () => {
    const path = await tempFile('a')
    const next: CallHandler = { handle: () => of('done') }
    await expect(
      lastValueFrom(interceptor.intercept(contextOf({ file: { path } }), next)),
    ).resolves.toBe('done')
    expect(existsSync(path)).toBe(false)
  })

  it('处理失败后同样删除临时文件并抛出原错误', async () => {
    const path = await tempFile('b')
    const error = new Error('校验失败')
    const next: CallHandler = { handle: () => throwError(() => error) }
    await expect(
      lastValueFrom(interceptor.intercept(contextOf({ file: { path } }), next)),
    ).rejects.toBe(error)
    expect(existsSync(path)).toBe(false)
  })

  it('支持多文件字段，文件已不存在时不报错', async () => {
    const a = await tempFile('c')
    const b = await tempFile('d')
    const request = {
      files: { video: [{ path: a }], cover: [{ path: b }, { path: join(dir, 'x') }] },
    }
    expect(uploadedFilePaths(request)).toEqual([a, b, join(dir, 'x')])
    await lastValueFrom(interceptor.intercept(contextOf(request), { handle: () => of(null) }))
    expect(existsSync(a) || existsSync(b)).toBe(false)
    expect(uploadedFilePaths({ files: [{ path: a }] })).toEqual([a])
    expect(uploadedFilePaths({ file: { buffer: Buffer.from('x') } })).toEqual([])
  })
})
