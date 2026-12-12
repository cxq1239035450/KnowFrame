/**
 * @file 存储本地磁盘适配器
 * @description 把对象保存为根目录下的文件，key 以 / 分隔映射为子目录；拒绝绝对路径、.. 等越出根目录的 key，写入（含从本地文件复制）先落临时文件再重命名，避免读到半个文件；支持按字节范围流式读取。适用于单机部署，多实例部署需改用对象存储。
 */
import { randomUUID } from 'crypto'
import {
  copyFile,
  type FileHandle,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'path'
import type { Readable } from 'stream'
import { IntegrationError } from '../../integration.error'
import type {
  PutFileInput,
  PutObjectInput,
  StorageByteRange,
  StorageObjectStat,
  StoragePort,
} from '../storage.port'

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

  async putFile(input: PutFileInput): Promise<{ key: string }> {
    const filePath = this.resolveKey(input.key)
    const tempPath = `${filePath}.tmp-${randomUUID()}`
    try {
      await mkdir(dirname(filePath), { recursive: true })
      await copyFile(input.filePath, tempPath)
      await rename(tempPath, filePath)
    } catch (error) {
      await rm(tempPath, { force: true })
      throw new IntegrationError(
        CAPABILITY,
        `写入本地存储失败（${input.key}）：${errorMessage(error)}`,
        errorCode(error) !== 'ENOENT',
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
      return this.missingOrThrow(error, key)
    }
  }

  async stat(key: string): Promise<StorageObjectStat | null> {
    const filePath = this.resolveKey(key)
    try {
      const info = await stat(filePath)
      return info.isFile() ? { size: info.size } : null
    } catch (error) {
      return this.missingOrThrow(error, key)
    }
  }

  async getStream(key: string, range?: StorageByteRange): Promise<Readable | null> {
    const filePath = this.resolveKey(key)
    let handle: FileHandle
    try {
      // 先打开文件，缺失时同步返回 null，而不是让调用方在流的 error 事件里才发现
      handle = await open(filePath, 'r')
    } catch (error) {
      return this.missingOrThrow(error, key)
    }
    return handle.createReadStream(range ? { start: range.start, end: range.end } : {})
  }

  private missingOrThrow(error: unknown, key: string): null {
    const code = errorCode(error)
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'EISDIR') return null
    throw new IntegrationError(
      CAPABILITY,
      `读取本地存储失败（${key}）：${errorMessage(error)}`,
      true,
      { cause: error },
    )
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
