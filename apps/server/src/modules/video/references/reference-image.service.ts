/**
 * @file 视频参考图服务
 * @description 生成任务下人工上传的首帧图与参考图的查询、上传（校验大小与 PNG/JPEG/WebP 格式；参考图数量有上限，首帧图只保留最新一张）、删除与读取，以及供渲染读取首帧图与参考图在存储中的位置与哈希。删除或替换只删除数据库记录、保留存储中的图片：已提交的镜头请求快照可能仍引用它们，恢复核对或重新提交时需要读取。
 */
import { randomUUID } from 'crypto'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import {
  ErrorCode,
  VIDEO_MAX_IMAGE_BYTES,
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoReferenceRole,
  type VideoReferenceImageSet,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { sniffImage } from '@utils/image.util'
import { type ClipImageRef, imageRefOf } from '../clips/clip-plan'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import type { StoredMedia } from '../studio/media.util'
import { latestFirstFrame, toReferenceImageSet } from './reference-image.mapper'

/** multer 解析出的上传文件中本服务用到的部分 */
export interface UploadedReferenceImage {
  buffer: Buffer
  size: number
}

/** 渲染使用的首帧图与参考图（按上传时间正序） */
export interface RenderReferenceImages {
  firstFrame?: ClipImageRef
  references: ClipImageRef[]
}

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

export function referenceImageStorageKey(
  generationId: string,
  imageId: string,
  ext: string,
): string {
  return `video-studio/references/${generationId}/${imageId}.${ext}`
}

const ORDER = { createdAt: 'ASC', id: 'ASC' } as const

@Injectable()
export class ReferenceImageService {
  private readonly logger = new Logger(ReferenceImageService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoReferenceImageEntity)
    private readonly imageRepository: Repository<VideoReferenceImageEntity>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async getSet(id: string): Promise<VideoReferenceImageSet> {
    await this.assertGeneration(id)
    return toReferenceImageSet(id, await this.listRows(id))
  }

  /** 上传首帧图（替换已有的）或参考图（超过上限返回 409） */
  async upload(
    id: string,
    role: VideoReferenceRole,
    image?: UploadedReferenceImage,
  ): Promise<VideoReferenceImageSet> {
    if (!image || image.size === 0) throw validationFailed('请上传图片')
    if (image.size > VIDEO_MAX_IMAGE_BYTES || image.buffer.length > VIDEO_MAX_IMAGE_BYTES) {
      throw validationFailed(`图片不能超过 ${VIDEO_MAX_IMAGE_BYTES / 1024 / 1024} MB`)
    }
    const sniffed = sniffImage(image.buffer)
    if (!sniffed) throw validationFailed('图片只支持 PNG、JPEG、WebP')
    await this.assertGeneration(id)
    if (role === VideoReferenceRole.REFERENCE) {
      const count = await this.imageRepository.count({ where: { generationId: id, role } })
      if (count >= VIDEO_MAX_REFERENCE_IMAGES) throw this.tooMany()
    }

    const imageId = randomUUID()
    const storageKey = referenceImageStorageKey(id, imageId, sniffed.extension)
    await this.storage.put({
      key: storageKey,
      body: image.buffer,
      contentType: sniffed.contentType,
    })
    await this.imageRepository.insert({
      id: imageId,
      generationId: id,
      role,
      storageKey,
      contentType: sniffed.contentType,
      sha256: sha256(image.buffer),
    })
    // 插入后再按统一顺序裁剪，并发上传时各请求得出相同的保留结果，不会互相删光
    const rows = await this.imageRepository.find({
      where: { generationId: id, role },
      order: ORDER,
    })
    if (role === VideoReferenceRole.FIRST_FRAME) {
      const stale = rows.slice(0, -1).map(row => row.id)
      if (stale.length) await this.imageRepository.delete({ id: In(stale), generationId: id })
    } else if (rows.findIndex(row => row.id === imageId) >= VIDEO_MAX_REFERENCE_IMAGES) {
      await this.imageRepository.delete({ id: imageId, generationId: id })
      throw this.tooMany()
    }
    this.logger.log({ msg: '已上传视频参考图', generationId: id, imageId, role })
    return this.getSet(id)
  }

  async remove(id: string, imageId: string): Promise<VideoReferenceImageSet> {
    await this.assertGeneration(id)
    const result = await this.imageRepository.delete({ id: imageId, generationId: id })
    if (!result.affected) throw BusinessException.notFound('参考图', imageId)
    this.logger.log({ msg: '已删除视频参考图', generationId: id, imageId })
    return this.getSet(id)
  }

  async getImage(id: string, imageId: string): Promise<StoredMedia> {
    const row = await this.imageRepository.findOne({ where: { id: imageId, generationId: id } })
    if (!row) throw BusinessException.notFound('参考图', imageId)
    const stat = await this.storage.stat(row.storageKey)
    if (!stat) throw BusinessException.notFound('参考图', imageId)
    return { key: row.storageKey, contentType: row.contentType, size: stat.size }
  }

  /** 渲染时使用的首帧图与参考图：只给出存储位置与内容哈希，进入镜头生成快照 */
  async loadForRender(generation: VideoGenerationEntity): Promise<RenderReferenceImages> {
    const rows = await this.listRows(generation.id)
    const refOf = (row: VideoReferenceImageEntity): ClipImageRef => {
      const ref = imageRefOf(row.storageKey, row.sha256)
      if (!ref) throw new Error(`参考图信息不完整：${row.id}`)
      return ref
    }
    const firstFrame = latestFirstFrame(rows)
    return {
      ...(firstFrame ? { firstFrame: refOf(firstFrame) } : {}),
      references: rows.filter(row => row.role === VideoReferenceRole.REFERENCE).map(refOf),
    }
  }

  /** 是否已上传首帧图 */
  async hasFirstFrame(generationId: string): Promise<boolean> {
    const count = await this.imageRepository.count({
      where: { generationId, role: VideoReferenceRole.FIRST_FRAME },
    })
    return count > 0
  }

  private listRows(generationId: string): Promise<VideoReferenceImageEntity[]> {
    return this.imageRepository.find({ where: { generationId }, order: ORDER })
  }

  private async assertGeneration(id: string): Promise<void> {
    const exists = await this.generationRepository.findOne({ where: { id } })
    if (!exists) throw BusinessException.notFound('生成任务', id)
  }

  private tooMany(): BusinessException {
    return BusinessException.invalidState(
      `参考图最多 ${VIDEO_MAX_REFERENCE_IMAGES} 张，请先删除不需要的参考图`,
    )
  }
}
