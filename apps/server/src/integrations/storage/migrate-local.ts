/**
 * @file 本地媒体存储迁移
 * @description 保留对象 key，逐文件校验 SHA-256 后写入目标存储；同内容跳过、冲突停止、失败可重跑，不删除本地文件或跟随符号链接。
 */
import { createHash } from 'crypto'
import { lstat, readdir, readFile } from 'fs/promises'
import { extname, join, resolve } from 'path'
import type { StoragePort } from './storage.port'
import { IntegrationError } from '../integration.error'

export interface StorageMigrationResult {
  files: number
  bytes: number
  uploaded: number
  skipped: number
  dryRun: boolean
}

const contentTypes: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json',
}
const digest = (body: Buffer): string => createHash('sha256').update(body).digest('hex')

export async function migrateLocalStorage(
  rootDir: string,
  target?: StoragePort,
): Promise<StorageMigrationResult> {
  const root = resolve(rootDir)
  if ((await lstat(root)).isSymbolicLink())
    throw new IntegrationError('storage', '迁移根目录不能为符号链接', false)
  const result: StorageMigrationResult = {
    files: 0,
    bytes: 0,
    uploaded: 0,
    skipped: 0,
    dryRun: !target,
  }
  async function visit(directory: string, prefix: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (entry.isSymbolicLink())
        throw new IntegrationError('storage', '迁移目录包含符号链接，请先处理', false)
      if (entry.name.includes('.tmp-')) continue
      const path = join(directory, entry.name)
      const key = [prefix, entry.name].filter(Boolean).join('/')
      if (entry.isDirectory()) {
        await visit(path, key)
        continue
      }
      if (!entry.isFile()) continue
      result.files++
      result.bytes += (await lstat(path)).size
      if (!target) continue
      const body = await readFile(path)
      const existing = await target.get(key)
      if (existing) {
        if (digest(existing) !== digest(body))
          throw new IntegrationError('storage', `迁移冲突，目标对象内容不同：${key}`, false)
        result.skipped++
        continue
      }
      await target.put({
        key,
        body,
        contentType: contentTypes[extname(key).toLowerCase()] ?? 'application/octet-stream',
      })
      const saved = await target.get(key)
      if (!saved || digest(saved) !== digest(body))
        throw new IntegrationError('storage', `迁移后内容校验失败：${key}`, false)
      result.uploaded++
    }
  }
  await visit(root, '')
  return result
}
