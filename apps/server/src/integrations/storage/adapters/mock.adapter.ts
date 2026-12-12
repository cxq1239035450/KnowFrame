/**
 * @file 存储 mock 适配器
 * @description 把对象保存在进程内存中，进程重启后丢失，且不在 API 与独立 worker 进程之间共享，仅用于本地单进程开发与测试；不支持签名链接，媒体接口走流式读取。
 */
import { readFile } from 'fs/promises'
import { Readable } from 'stream'
import type {
  PutFileInput,
  PutObjectInput,
  StorageByteRange,
  StorageObjectStat,
  StoragePort,
} from '../storage.port'

export class MockStorageAdapter implements StoragePort {
  private readonly objects = new Map<string, Buffer>()

  async put(input: PutObjectInput): Promise<{ key: string }> {
    this.objects.set(input.key, input.body)
    return { key: input.key }
  }

  async putFile(input: PutFileInput): Promise<{ key: string }> {
    this.objects.set(input.key, await readFile(input.filePath))
    return { key: input.key }
  }

  async get(key: string): Promise<Buffer | null> {
    return this.objects.get(key) ?? null
  }

  async stat(key: string): Promise<StorageObjectStat | null> {
    const body = this.objects.get(key)
    return body ? { size: body.length } : null
  }

  async getStream(key: string, range?: StorageByteRange): Promise<Readable | null> {
    const body = this.objects.get(key)
    if (!body) return null
    return Readable.from([range ? body.subarray(range.start, range.end + 1) : body])
  }
}
