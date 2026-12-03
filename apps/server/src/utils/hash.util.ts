/**
 * @file 哈希工具
 * @description 提供内容哈希计算，用于去重与幂等键。
 */
import { createHash } from 'crypto'

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}
