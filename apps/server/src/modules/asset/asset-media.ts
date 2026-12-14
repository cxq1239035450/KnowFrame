/**
 * @file 素材图片响应
 * @description 把素材图片写入 Express 响应：存储能签发短期只读链接（OSS）时 302 跳转，否则完整流式写出。素材只有图片，不需要按 Range 分段读取。
 */
import { HttpStatus } from '@nestjs/common'
import type { Response } from 'express'
import { pipeline } from 'stream/promises'
import type { StoragePort } from '@integrations/storage/storage.port'
import { BusinessException } from '@exceptions/business.exception'
import type { AssetMedia } from './asset-library.service'

export async function sendAssetMedia(
  res: Response,
  storage: StoragePort,
  media: AssetMedia,
): Promise<void> {
  const url = storage.createReadUrl ? await storage.createReadUrl(media.key) : null
  res.setHeader('Cache-Control', 'no-store')
  if (url) {
    res.redirect(HttpStatus.FOUND, url)
    return
  }
  const stream = await storage.getStream(media.key)
  if (!stream) throw BusinessException.notFound('素材文件', media.key.split('/').at(-1) ?? '')
  res.status(HttpStatus.OK)
  res.setHeader('Content-Type', media.contentType)
  res.setHeader('Content-Length', String(media.size))
  await pipeline(stream, res)
}
