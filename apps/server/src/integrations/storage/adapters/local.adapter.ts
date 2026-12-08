/**
 * @file 存储本地磁盘适配器
 * @description 把对象保存为根目录下的文件，key 以 / 分隔映射为子目录；拒绝绝对路径、.. 等越出根目录的 key，写入先落临时文件再重命名，避免读到半个文件。适用于单机部署，多实例部署需改用对象存储。
 */
import { randomUUID } from 'crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'path'
import { IntegrationError } from '../../integration.error'
import type { PutObjectInput, StoragePort } from '../storage.port'

const CAPABILITY = 'storage'

/** 冒号会在 Windows 上被解释为盘符或 NTFS 备用数据流 */
const FORBIDDEN_SEGMENT = /[\\:\0]/

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : undefined
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class LocalStorageAdapter implements StoragePort {
  readonly rootDir: string

  /** rootDir 为相对路径时相对进程工作目录解析 */
  constructor(rootDir: string) {
    this.rootDir = resolve(process.cwd(), rootDir)
  }

  async put(input: PutObjectInput): Promise<{ key: string }> {
    const filePath = this.resolveKey(input.key)
    const tempPath = `${filePath}.tmp-${randomUUID()}`
    try {
      await mkdir(dirname(filePath), { recursive: true })
      await writeFile(tempPath, input.body)
      await rename(tempPath, filePath)
    } catch (error) {
      await rm(tempPath, { force: true })
      throw new IntegrationError(
        CAPABILITY,
        `写入本地存储失败（${input.key}）：${errorMessage(error)}`,
        true,
        { cause: error },
      )
    }
    return { key: input.key }
  }

  async get(key: string): Promise<Buffer | null> {
    const filePath = this.resolveKey(key)
    try {
      return await readFile(filePath)
    } catch (error) {
      const code = errorCode(error)
      if (code === 'ENOENT' || code === 'ENOTDIR') return null
      throw new IntegrationError(
        CAPABILITY,
        `读取本地存储失败（${key}）：${errorMessage(error)}`,
        true,
        { cause: error },
      )
    }
  }

  private resolveKey(key: string): string {
    const segments = key.split('/')
    const invalid =
      !key ||
      isAbsolute(key) ||
      segments.some(s => s === '' || s === '.' || s === '..' || FORBIDDEN_SEGMENT.test(s))
    const filePath = resolve(this.rootDir, ...segments)
    const rel = relative(this.rootDir, filePath)
    const outside = rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)
    if (invalid || !rel || outside) {
      throw new IntegrationError(CAPABILITY, `非法的存储 key：${key}`, false)
    }
    return filePath
  }
}
