/**
 * @file HTTP 字节范围工具
 * @description 纯函数：解析单段 HTTP Range 请求头，供视频媒体与素材库媒体（音频需要按 Range 拖动播放）的流式响应共用。不读取存储。
 */
export type ByteRange = { start: number; end: number }

/**
 * 解析单段 Range 请求头。没有或无法识别（含多段）时返回 null，按完整内容响应；
 * 范围无法满足时返回 'invalid'，应响应 416。
 */
export function parseByteRange(
  header: string | undefined,
  size: number,
): ByteRange | 'invalid' | null {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return null
  const startRaw = match[1] ?? ''
  const endRaw = match[2] ?? ''
  if (startRaw === '' && endRaw === '') return 'invalid'
  let start: number
  let end: number
  if (startRaw === '') {
    const suffix = Number(endRaw)
    if (suffix === 0) return 'invalid'
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(startRaw)
    end = endRaw === '' ? size - 1 : Math.min(Number(endRaw), size - 1)
  }
  if (start >= size || start > end) return 'invalid'
  return { start, end }
}
