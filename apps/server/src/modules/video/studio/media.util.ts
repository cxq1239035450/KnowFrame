/**
 * @file 视频工作室媒体工具
 * @description 纯函数：按文件签名识别参考图片（PNG/JPEG/WebP，实现位于 utils/image.util）与上传视频（MP4/MOV/WebM）的真实类型（不信任客户端提供的文件名或 MIME），以及解析 HTTP Range 请求头（实现位于 utils/byte-range.util）。
 */
export { type SniffedImage, sniffImage } from '@utils/image.util'
export { type ByteRange, parseByteRange } from '@utils/byte-range.util'

export interface SniffedVideo {
  extension: 'mp4' | 'mov' | 'webm'
  contentType: 'video/mp4' | 'video/quicktime' | 'video/webm'
}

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
