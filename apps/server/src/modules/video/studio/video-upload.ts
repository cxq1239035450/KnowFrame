/**
 * @file 视频上传文件工具
 * @description 视频上传的 multer 配置（写入系统临时目录，大小上限沿用共享常量）与上传文件检查：按文件头识别真实格式，流式计算 sha256，不把整个视频读入内存。临时文件由 UploadCleanupInterceptor 在请求结束后删除，这里只读取。
 */
import { open } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { HttpStatus } from '@nestjs/common'
import type { MulterModuleOptions } from '@nestjs/platform-express'
import { ErrorCode, VIDEO_MAX_UPLOAD_BYTES } from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { sha256File } from '@utils/hash.util'
import { type SniffedVideo, sniffVideo } from './media.util'

export const VIDEO_UPLOAD_TMP_DIR = join(tmpdir(), 'knowframe-uploads')

export const VIDEO_UPLOAD_OPTIONS: MulterModuleOptions = {
  dest: VIDEO_UPLOAD_TMP_DIR,
  limits: { fileSize: VIDEO_MAX_UPLOAD_BYTES },
}

/** 识别视频签名所需的文件头长度 */
const SNIFF_BYTES = 16

/** multer 磁盘存储解析出的上传文件中用到的部分 */
export interface UploadedVideoFile {
  path: string
  size: number
  originalname?: string
}

export interface InspectedVideo {
  path: string
  sniffed: SniffedVideo
  sha256: string
  bytes: number
}

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

export async function inspectUploadedVideo(
  file: UploadedVideoFile | undefined,
): Promise<InspectedVideo> {
  if (!file || file.size === 0) throw validationFailed('请上传视频文件')
  if (file.size > VIDEO_MAX_UPLOAD_BYTES) {
    throw validationFailed(`视频不能超过 ${VIDEO_MAX_UPLOAD_BYTES / 1024 / 1024} MB`)
  }
  const sniffed = sniffVideo(await readHead(file.path, SNIFF_BYTES))
  if (!sniffed) throw validationFailed('只支持 MP4、MOV、WebM 视频')
  return { path: file.path, sniffed, sha256: await sha256File(file.path), bytes: file.size }
}

async function readHead(filePath: string, length: number): Promise<Buffer> {
  const handle = await open(filePath, 'r')
  try {
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}
