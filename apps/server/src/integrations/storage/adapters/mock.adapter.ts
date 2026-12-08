/**
 * @file 存储 mock 适配器
 * @description 把对象保存在进程内存中，进程重启后丢失，仅用于本地开发与测试。
 */
import type { PutObjectInput, StoragePort } from '../storage.port'

export class MockStorageAdapter implements StoragePort {
  private readonly objects = new Map<string, Buffer>()

  async put(input: PutObjectInput): Promise<{ key: string }> {
    this.objects.set(input.key, input.body)
    return { key: input.key }
  }

  async get(key: string): Promise<Buffer | null> {
    return this.objects.get(key) ?? null
  }
}
