/**
 * @file 媒体响应工具
 * @description 把从存储读出的视频按 HTTP Range 请求写入 Express 响应：200 完整、206 部分、416 无法满足；成片与视频分析的媒体接口共用。只负责响应写出，不负责鉴权与读取存储。
 */
import { HttpStatus } from '@nestjs/common'
import type { Response } from 'express'
import { parseByteRange, type StoredObject } from './media.util'

export function sendRangedMedia(
  res: Response,
  media: StoredObject,
  rangeHeader: string | undefined,
): void {
  const size = media.body.length
  const range = parseByteRange(rangeHeader, size)
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Cache-Control', 'no-store')
  if (range === 'invalid') {
    res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
    res.setHeader('Content-Range', `bytes */${size}`)
    res.end()
    return
  }
  // 状态码需要随 Range 变化，因此直接写响应，而不是返回 StreamableFile 交给统一响应处理
  res.setHeader('Content-Type', media.contentType)
  if (!range) {
    res.status(HttpStatus.OK).setHeader('Content-Length', String(size))
    res.end(media.body)
    return
  }
  res.status(HttpStatus.PARTIAL_CONTENT)
  res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
  res.setHeader('Content-Length', String(range.end - range.start + 1))
  res.end(media.body.subarray(range.start, range.end + 1))
}
