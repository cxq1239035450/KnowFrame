/**
 * @file 临时目录清理工具
 * @description 删除外部进程用过的临时工作目录。Windows 上 CLI 子进程或杀毒扫描可能短暂占用目录（EBUSY/EPERM），先重试；仍失败时返回 false 交给调用方记录日志，不让清理失败覆盖已经得到的结果。
 */
import { rm } from 'fs/promises'

type RemoveDir = (path: string, options: Parameters<typeof rm>[1]) => Promise<void>

export async function removeTempDir(dir: string, remove: RemoveDir = rm): Promise<boolean> {
  try {
    await remove(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    return true
  } catch {
    return false
  }
}
