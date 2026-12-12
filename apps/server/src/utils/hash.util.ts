/**
 * @file 哈希工具
 * @description 提供文本、二进制内容与本地文件的哈希计算，用于去重与幂等键；文件按流读取，不整体载入内存。
 */
import { createHash } from 'crypto'
import { createReadStream } from 'fs'

/** 字符串按 UTF-8 编码计算；Buffer 按原始字节计算（用于媒体文件去重） */
export function sha256(data: string | Buffer): string {
  const hash = createHash('sha256')
  return (typeof data === 'string' ? hash.update(data, 'utf8') : hash.update(data)).digest('hex')
}

/** 与 sha256(文件内容 Buffer) 结果一致 */
export async function sha256File(filePath: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer)
  return hash.digest('hex')
}
