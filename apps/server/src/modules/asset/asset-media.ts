/**
 * @file 素材媒体响应
 * @description 把素材文件（图片或背景音乐）写入 Express 响应：存储能签发短期只读链接（OSS）时 302 跳转，由浏览器直接按 Range 读取；否则按 HTTP Range 流式写出（200 完整、206 部分、416 无法满足，HEAD 只写头），让 <audio> 可以拖动播放。客户端中断时销毁读取流。
 */
import { HttpStatus, Logger } from '@nestjs/common'
import type { Response } from 'express'
import { pipeline } from 'stream/promises'
import type { StoragePort } from '@integrations/storage/storage.port'
import { BusinessException } from '@exceptions/business.exception'
import { parseByteRange } from '@utils/byte-range.util'
import type { AssetMedia } from './asset-library.service'

const logger = new Logger('AssetMedia')

export async function sendAssetMedia(
  res: Response,
  storage: StoragePort,
  media: AssetMedia,
  rangeHeader?: string,
): Promise<void> {
  const url = storage.createReadUrl ? await storage.createReadUrl(media.key) : null
  res.setHeader('Cache-Control', 'no-store')
  if (url) {
    res.redirect(HttpStatus.FOUND, url)
    return
  }
  const range = parseByteRange(rangeHeader, media.size)
  res.setHeader('Accept-Ranges', 'bytes')
  if (range === 'invalid') {
    res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
    res.setHeader('Content-Range', `bytes */${media.size}`)
    res.end()
    return
  }
  const headOnly = res.req.method === 'HEAD'
  const stream = headOnly ? null : await storage.getStream(media.key, range ?? undefined)
  if (!headOnly && !stream)
    throw BusinessException.notFound('素材文件', media.key.split('/').at(-1) ?? '')
  res.setHeader('Content-Type', media.contentType)
  if (range) {
    res.status(HttpStatus.PARTIAL_CONTENT)
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${media.size}`)
    res.setHeader('Content-Length', String(range.end - range.start + 1))
  } else {
    res.status(HttpStatus.OK)
    res.setHeader('Content-Length', String(media.size))
  }
  if (!stream) {
    res.end()
    return
  }
  try {
    await pipeline(stream, res)
  } catch (error) {
    // 拖动播放时浏览器会中断旧请求；响应头已发出，只记录非中断的读取失败
    if (error instanceof Error && 'code' in error && error.code === 'ERR_STREAM_PREMATURE_CLOSE')
      return
    logger.warn({
      msg: '素材媒体流写出失败',
      key: media.key,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
