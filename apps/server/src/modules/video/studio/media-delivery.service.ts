/**
 * @file 媒体交付服务
 * @description 媒体接口的统一出口：存储能签发短期只读链接（OSS）时 302 跳转到签名链接，由浏览器直接按 Range 读取对象存储；否则通过存储接口按范围流式写出。调用方先确认媒体存在并给出 key、类型与大小；签名链接有效期沿用 OSS_SIGNED_URL_TTL_SEC，不写入数据库或日志。
 */
import { Inject, Injectable } from '@nestjs/common'
import type { Response } from 'express'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sendMediaRedirect, sendRangedMedia } from './media-response'
import type { StoredMedia } from './media.util'

@Injectable()
export class MediaDeliveryService {
  constructor(@Inject(STORAGE_PORT) private readonly storage: StoragePort) {}

  async send(res: Response, media: StoredMedia, rangeHeader: string | undefined): Promise<void> {
    const url = this.storage.createReadUrl ? await this.storage.createReadUrl(media.key) : null
    if (url) {
      sendMediaRedirect(res, url)
      return
    }
    await sendRangedMedia(res, media, rangeHeader, range =>
      this.storage.getStream(media.key, range),
    )
  }
}
