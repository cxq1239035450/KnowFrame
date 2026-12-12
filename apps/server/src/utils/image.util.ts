/**
 * @file 图片工具
 * @description 纯函数：按文件签名识别 PNG/JPEG/WebP 的真实类型（不信任文件名或 MIME）、从文件头读取像素尺寸，以及编码纯色 PNG（供 mock 适配器生成确定性的占位图）。
 */
import { crc32, deflateSync } from 'zlib'
import type { ImageExtension } from '@integrations/integration.types'

export interface SniffedImage {
  extension: ImageExtension
  contentType: 'image/png' | 'image/jpeg' | 'image/webp'
}

export function sniffImage(bytes: Buffer): SniffedImage | undefined {
  if (bytes.length >= 8 && bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
    return { extension: 'png', contentType: 'image/png' }
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { extension: 'jpg', contentType: 'image/jpeg' }
  }
  if (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { extension: 'webp', contentType: 'image/webp' }
  }
  return undefined
}

export interface ImageSize {
  width: number
  height: number
}

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
])

function jpegSize(bytes: Buffer): ImageSize | undefined {
  let offset = 2
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return undefined
    const marker = bytes[offset + 1] as number
    // 0xFF 填充字节与无长度的独立标记（RSTn、TEM）直接跳过
    if (marker === 0xff) {
      offset += 1
      continue
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2
      continue
    }
    if (JPEG_SOF_MARKERS.has(marker)) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) }
    }
    offset += 2 + bytes.readUInt16BE(offset + 2)
  }
  return undefined
}

function webpSize(bytes: Buffer): ImageSize | undefined {
  if (bytes.length < 30) return undefined
  const chunk = bytes.toString('ascii', 12, 16)
  if (chunk === 'VP8 ') {
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff }
  }
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8X') {
    return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 }
  }
  return undefined
}

/** 从文件头读取 PNG/JPEG/WebP 的像素尺寸；格式无法识别或文件头不完整时返回 undefined */
export function readImageSize(bytes: Buffer): ImageSize | undefined {
  const type = sniffImage(bytes)?.extension
  let size: ImageSize | undefined
  if (type === 'png' && bytes.length >= 24) {
    size = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  } else if (type === 'jpg') {
    size = jpegSize(bytes)
  } else if (type === 'webp') {
    size = webpSize(bytes)
  }
  return size && size.width > 0 && size.height > 0 ? size : undefined
}
function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

/** 编码一张纯色 RGB PNG；同样的参数总是得到同样的字节 */
export function encodeSolidPng(
  width: number,
  height: number,
  [r, g, b]: readonly [number, number, number],
): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.writeUInt8(8, 8) // 位深
  header.writeUInt8(2, 9) // RGB
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x += 1) row.set([r, g, b], 1 + x * 3)
  const pixels = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}
