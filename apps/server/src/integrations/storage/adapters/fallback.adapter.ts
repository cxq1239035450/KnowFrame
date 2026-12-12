/**
 * @file 存储迁移读取兼容适配器
 * @description 所有写入只进入主存储；仅对象明确不存在时读取旧本地文件，连接或鉴权失败不能静默回退。签名链接只对主存储中存在的对象签发，旧本地对象返回 null 交由调用方流式读取。
 */
import type { Readable } from 'stream'
import type {
  PutFileInput,
  PutObjectInput,
  StorageByteRange,
  StorageObjectStat,
  StoragePort,
} from '../storage.port'

export class FallbackStorageAdapter implements StoragePort {
  constructor(
    private readonly primary: StoragePort,
    private readonly legacy: StoragePort,
  ) {}

  put(input: PutObjectInput): Promise<{ key: string }> {
    return this.primary.put(input)
  }

  putFile(input: PutFileInput): Promise<{ key: string }> {
    return this.primary.putFile(input)
  }

  async get(key: string): Promise<Buffer | null> {
    return (await this.primary.get(key)) ?? this.legacy.get(key)
  }

  async stat(key: string): Promise<StorageObjectStat | null> {
    return (await this.primary.stat(key)) ?? this.legacy.stat(key)
  }

  async getStream(key: string, range?: StorageByteRange): Promise<Readable | null> {
    return (await this.primary.getStream(key, range)) ?? this.legacy.getStream(key, range)
  }

  async createReadUrl(key: string, expiresInSec?: number): Promise<string | null> {
    if (!this.primary.createReadUrl || !(await this.primary.stat(key))) return null
    return this.primary.createReadUrl(key, expiresInSec)
  }
}
