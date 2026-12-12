/**
 * @file 媒体响应工具
 * @description 把存储中的媒体写入 Express 响应：签名链接可用时 302 跳转；否则按 HTTP Range 流式写出（200 完整、206 部分、416 无法满足，HEAD 只写响应头），只读取请求的字节范围，客户端中断时销毁读取流。成片、视频分析、镜头素材与参考图片的媒体接口共用；不负责鉴权、存在性判断与签名。
 */
import { HttpStatus, Logger } from '@nestjs/common'
import type { Response } from 'express'
import type { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { ErrorCode } from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { type ByteRange, parseByteRange, type StoredMedia } from './media.util'

const logger = new Logger('MediaResponse')

export type OpenMediaStream = (range?: ByteRange) => Promise<Readable | null>

export function sendMediaRedirect(res: Response, url: string): void {
  // 签名链接短期有效，不允许浏览器或代理缓存跳转结果
  res.setHeader('Cache-Control', 'no-store')
  res.redirect(HttpStatus.FOUND, url)
}

export async function sendRangedMedia(
  res: Response,
  media: StoredMedia,
  rangeHeader: string | undefined,
  open: OpenMediaStream,
): Promise<void> {
  const size = media.size
  const range = parseByteRange(rangeHeader, size)
  if (range === 'invalid') {
    res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Range', `bytes */${size}`)
    res.end()
    return
  }
  const headOnly = res.req.method === 'HEAD'
  // HEAD 不读取内容；GET 先打开流再写响应头，对象在判断存在后被删除时仍能走统一的 404 错误响应
  const stream = headOnly ? null : await open(range ?? undefined)
  if (!headOnly && !stream) {
    throw new BusinessException(ErrorCode.NOT_FOUND, '媒体文件不存在', HttpStatus.NOT_FOUND)
  }

  // 状态码需要随 Range 变化，因此直接写响应，而不是返回 StreamableFile 交给统一响应处理
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', media.contentType)
  if (range) {
    res.status(HttpStatus.PARTIAL_CONTENT)
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
    res.setHeader('Content-Length', String(range.end - range.start + 1))
  } else {
    res.status(HttpStatus.OK)
    res.setHeader('Content-Length', String(size))
  }
  if (!stream) {
    res.end()
    return
  }
  try {
    // pipeline 在客户端中断或读取失败时销毁两端，避免读取流泄漏
    await pipeline(stream, res)
  } catch (error) {
    if (isClientAbort(error)) return
    // 响应头已发出，无法再改写为错误响应，只记录日志
    logger.warn({
      msg: '媒体流写出失败',
      key: media.key,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

function isClientAbort(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ERR_STREAM_PREMATURE_CLOSE'
  )
}
