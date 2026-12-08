/**
 * @file 参考图片预处理
 * @description 上传前在浏览器里校验图片格式，并把边长或体积超限的照片用 canvas 缩放、重新编码为 JPEG，保证不超过服务端的图片大小上限。
 */
import { VIDEO_IMAGE_MIME_TYPES, VIDEO_MAX_IMAGE_BYTES } from '@knowframe/shared'

export const IMAGE_MAX_SIDE = 2048
/** 体积接近上限时也重新编码，留出 multipart 开销的余量 */
const SIZE_SAFETY_RATIO = 0.9
const JPEG_QUALITY = 0.9

export interface ImageResizePlan {
  resize: boolean
  width: number
  height: number
}

export interface PreparedImage {
  blob: Blob
  name: string
  width: number
  height: number
  /** 是否经过缩放或重新编码 */
  compressed: boolean
}

export function isSupportedImageType(type: string): boolean {
  return (VIDEO_IMAGE_MIME_TYPES as readonly string[]).includes(type)
}

export function planImageResize(
  source: { width: number; height: number; bytes: number },
  maxBytes: number = VIDEO_MAX_IMAGE_BYTES,
  maxSide: number = IMAGE_MAX_SIDE,
): ImageResizePlan {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height, 1))
  if (scale === 1 && source.bytes <= maxBytes * SIZE_SAFETY_RATIO) {
    return { resize: false, width: source.width, height: source.height }
  }
  return {
    resize: true,
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  if (!isSupportedImageType(file.type)) throw new Error('只支持 PNG、JPEG、WebP 图片')
  const bitmap = await createImageBitmap(file)
  try {
    const plan = planImageResize({ width: bitmap.width, height: bitmap.height, bytes: file.size })
    if (!plan.resize) {
      return {
        blob: file,
        name: file.name,
        width: plan.width,
        height: plan.height,
        compressed: false,
      }
    }
    const canvas = document.createElement('canvas')
    canvas.width = plan.width
    canvas.height = plan.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('浏览器不支持图片压缩')
    context.drawImage(bitmap, 0, 0, plan.width, plan.height)
    const blob = await canvasToBlob(canvas)
    if (!blob) throw new Error('图片压缩失败')
    if (blob.size > VIDEO_MAX_IMAGE_BYTES) throw new Error('压缩后仍超过 4 MB，请换一张图片')
    return { blob, name: 'image.jpg', width: plan.width, height: plan.height, compressed: true }
  } finally {
    bitmap.close()
  }
}
