/**
 * @file 哈希工具
 * @description 提供文本与二进制内容的哈希计算，用于去重与幂等键。
 */
import { createHash } from 'crypto'

/** 字符串按 UTF-8 编码计算；Buffer 按原始字节计算（用于媒体文件去重） */
export function sha256(data: string | Buffer): string {
  const hash = createHash('sha256')
  return (typeof data === 'string' ? hash.update(data, 'utf8') : hash.update(data)).digest('hex')
}
