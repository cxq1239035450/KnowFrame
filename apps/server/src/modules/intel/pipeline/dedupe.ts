/**
 * @file 去重
 * @description 计算归一化正文的内容哈希，并按哈希去除重复资料（保留首次出现的一条）。
 */
import { sha256 } from '@utils/hash.util'

/** 忽略空白与大小写差异，使转载时的排版变化不影响去重 */
export function contentHashOf(content: string): string {
  return sha256(content.replace(/\s+/g, '').toLowerCase())
}

export function dedupeByHash<T extends { contentHash: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter(item => {
    if (seen.has(item.contentHash)) return false
    seen.add(item.contentHash)
    return true
  })
}
