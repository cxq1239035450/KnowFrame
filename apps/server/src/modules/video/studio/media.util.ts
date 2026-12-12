/**
 * @file 视频工作室媒体工具
 * @description 纯函数：按文件签名识别参考图片（PNG/JPEG/WebP，实现位于 utils/image.util）与上传视频（MP4/MOV/WebM）的真实类型（不信任客户端提供的文件名或 MIME），以及解析 HTTP Range 请求头。
 */
export { type SniffedImage, sniffImage } from '@utils/image.util'

export interface SniffedVideo {
  extension: 'mp4' | 'mov' | 'webm'
  contentType: 'video/mp4' | 'video/quicktime' | 'video/webm'
}

export type ByteRange = { start: number; end: number }

/** 已确认存在于存储中的媒体对象，只携带元数据，内容由媒体响应按需流式读取 */
export interface StoredMedia {
  key: string
  contentType: string
  size: number
}

export function sniffVideo(bytes: Buffer): SniffedVideo | undefined {
  // ISO BMFF（MP4/MOV）在偏移 4 处为 ftyp box，随后 4 字节是主品牌；QuickTime 的主品牌为 "qt  "
  if (bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp') {
    return bytes.toString('ascii', 8, 12) === 'qt  '
      ? { extension: 'mov', contentType: 'video/quicktime' }
      : { extension: 'mp4', contentType: 'video/mp4' }
  }
  if (bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    return { extension: 'webm', contentType: 'video/webm' }
  }
  return undefined
}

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
