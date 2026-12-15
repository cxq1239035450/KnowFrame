/**
 * @file 视频参考图服务
 * @description 首帧与参考图的上传、从素材库添加、素材拓展生成后加入（标注为 AI 生成，按 id 幂等，名称自动去重）、替换、改名、删除、存入素材库（AI 生成的固定标注为 AI 生成）及审核查询（AI 生成的参考图在审核说明中注明不能作为实拍依据，并附上素材拓展需求的名称、用途与提示词，供审核时代替画面分析）。从素材库添加时直接引用素材的存储文件（素材文件写入后不再改动、归档也不删除）。名称与素材说明只用于展示和审核，不进入渲染快照，任务执行中也可改名。按照本任务普通参考图的顺序提供绑定 ID，首帧不参与绑定。任务执行中不可改图，替换时保留旧文件供恢复。
 */
import { randomUUID } from 'crypto'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import {
  AssetAuthenticity,
  AssetSource,
  type AttachAssetReferenceRequest,
  ErrorCode,
  type SaveAssetResult,
  type SaveToAssetLibraryRequest,
  VIDEO_MAX_IMAGE_BYTES,
  VIDEO_MAX_REFERENCE_NAME,
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoReferenceOrigin,
  VideoReferenceRole,
  type VideoReferenceImageSet,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { AssetLibraryService } from '@modules/asset/asset-library.service'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { sniffImage } from '@utils/image.util'
import { type ClipImageRef, type ClipReferenceImages, imageRefOf } from '../clips/clip-plan'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import type { StoredMedia } from '../studio/media.util'
import { latestFirstFrame, toReferenceImageSet } from './reference-image.mapper'

/** multer 解析出的上传文件中本服务用到的部分 */
export interface UploadedReferenceImage {
  buffer: Buffer
  size: number
}

/** 渲染使用的首帧图与参考图（按上传时间正序） */
export type RenderReferenceImages = ClipReferenceImages

/** 素材拓展生成参考图时的需求说明 */
export interface GeneratedImageNote {
  name: string
  purpose?: string
  prompt?: string
}

/** 审核素材时对一张参考图的说明：用户起的名称，以及从素材库添加时的来源与真实性 */
export interface ReferenceImageNote {
  name?: string
  origin?: string
  /** 素材拓展 AI 生成的参考图：审核时用这段说明代替画面分析，不送视觉 Agent */
  generated?: GeneratedImageNote
}

/** 素材拓展生成的一张图片 */
export interface GeneratedReferenceImage {
  /** 由调用方按需求与生成次数确定，重复加入同一 id 直接返回已有记录 */
  id: string
  name: string
  bytes: Buffer
}

const AI_GENERATED_NOTE = '由素材拓展 AI 生成，只能参考构图、场景与外观，不能作为实拍或事实依据'

/** 名称已被占用时加序号，保持在名称长度上限内 */
export function dedupeReferenceName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`
    const candidate = name.slice(0, VIDEO_MAX_REFERENCE_NAME - suffix.length).trim() + suffix
    if (!taken.has(candidate)) return candidate
  }
}

export interface StoredReferenceFile {
  storageKey: string
  contentType: string
  sha256: string
}

/** 加入后的参考图：实际使用的名称与存储文件，素材拓展据此记录首个版本 */
export interface AddedGeneratedImage extends StoredReferenceFile {
  id: string
  name: string
}

const AUTHENTICITY_TEXT: Record<AssetAuthenticity, string> = {
  [AssetAuthenticity.REAL_PHOTO]: '标注为实拍',
  [AssetAuthenticity.AI_GENERATED]: '标注为 AI 生成',
  [AssetAuthenticity.UNKNOWN]: '未标注是否实拍',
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
    private readonly activity: VideoStudioActivityService,
    private readonly assets: AssetLibraryService,
    @InjectRepository(VideoMaterialNeedEntity)
    private readonly needRepository: Repository<VideoMaterialNeedEntity>,
  ) {}

  async getSet(id: string): Promise<VideoReferenceImageSet> {
    await this.findGeneration(id)
    return toReferenceImageSet(id, await this.listRows(id))
  }

  /** 上传首帧图（替换已有的）或参考图（超过上限返回 409） */
  async upload(
    id: string,
    role: VideoReferenceRole,
    image?: UploadedReferenceImage,
    name?: string,
  ): Promise<VideoReferenceImageSet> {
    if (!image || image.size === 0) throw validationFailed('请上传图片')
    if (image.size > VIDEO_MAX_IMAGE_BYTES || image.buffer.length > VIDEO_MAX_IMAGE_BYTES) {
      throw validationFailed(`图片不能超过 ${VIDEO_MAX_IMAGE_BYTES / 1024 / 1024} MB`)
    }
    const sniffed = sniffImage(image.buffer)
    if (!sniffed) throw validationFailed('图片只支持 PNG、JPEG、WebP')
    return this.attach(id, role, name || null, null, VideoReferenceOrigin.UPLOAD, async imageId => {
      const storageKey = referenceImageStorageKey(id, imageId, sniffed.extension)
      await this.storage.put({
        key: storageKey,
        body: image.buffer,
        contentType: sniffed.contentType,
      })
      return { storageKey, contentType: sniffed.contentType, sha256: sha256(image.buffer) }
    })
  }

  /** 从素材库添加首帧图或参考图，未填名称时沿用素材名称；限制与上传相同 */
  async attachFromAsset(
    id: string,
    input: AttachAssetReferenceRequest,
  ): Promise<VideoReferenceImageSet> {
    await this.findGeneration(id)
    const picked = await this.assets.pickImage(input.assetId)
    const name = input.name || picked.name.slice(0, VIDEO_MAX_REFERENCE_NAME).trim() || null
    const set = await this.attach(
      id,
      input.role,
      name,
      picked.id,
      VideoReferenceOrigin.ASSET,
      async () => ({
        storageKey: picked.storageKey,
        contentType: picked.contentType,
        sha256: picked.sha256,
      }),
    )
    await this.assets.recordUse(picked.id)
    return set
  }

  /** 把一张首帧图或参考图存入素材库，并记下对应素材；相同内容已在库中时返回已有素材 */
  async saveToLibrary(
    id: string,
    imageId: string,
    input: SaveToAssetLibraryRequest,
  ): Promise<SaveAssetResult> {
    await this.findGeneration(id)
    const row = await this.imageRepository.findOne({ where: { id: imageId, generationId: id } })
    if (!row) throw BusinessException.notFound('参考图', imageId)
    const bytes = await this.storage.get(row.storageKey)
    if (!bytes) throw BusinessException.notFound('参考图', imageId)
    const result = await this.assets.collect({
      bytes,
      source: AssetSource.REFERENCE_IMAGE,
      sourceGenerationId: id,
      sourceRef: imageId,
      defaultName:
        row.name?.trim() || (row.role === VideoReferenceRole.FIRST_FRAME ? '首帧图' : '参考图'),
      name: input.name,
      description: input.description,
      tags: input.tags,
      authenticity:
        row.origin === VideoReferenceOrigin.AI_GENERATED
          ? AssetAuthenticity.AI_GENERATED
          : (input.authenticity ?? AssetAuthenticity.UNKNOWN),
    })
    if (row.assetId !== result.asset.id)
      await this.imageRepository.update(
        { id: imageId, generationId: id },
        { assetId: result.asset.id },
      )
    this.logger.log({
      msg: '已把视频参考图存入素材库',
      generationId: id,
      imageId,
      assetId: result.asset.id,
      created: result.created,
    })
    return result
  }

  private async attach(
    id: string,
    role: VideoReferenceRole,
    name: string | null,
    assetId: string | null,
    origin: VideoReferenceOrigin,
    store: (imageId: string) => Promise<StoredReferenceFile>,
  ): Promise<VideoReferenceImageSet> {
    const generation = await this.findGeneration(id)
    await this.activity.assertIdle(generation)
    const attempt = generation.attempt
    if (role === VideoReferenceRole.REFERENCE) {
      const count = await this.imageRepository.count({ where: { generationId: id, role } })
      if (count >= VIDEO_MAX_REFERENCE_IMAGES) throw this.tooMany()
    }

    const imageId = randomUUID()
    const file = await store(imageId)
    // 上传期间可能已有另一页提交了镜头生成。此时保留原始引用。
    if ((await this.findGeneration(id)).attempt !== attempt)
      throw BusinessException.invalidState('上传期间任务已更新，请刷新后重新选择图片')
    await this.imageRepository.insert({
      id: imageId,
      generationId: id,
      role,
      name,
      assetId,
      origin,
      ...file,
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
    this.logger.log({ msg: '已添加视频参考图', generationId: id, imageId, role, assetId })
    return this.getSet(id)
  }

  /**
   * 加入素材拓展生成的参考图：不检查任务是否执行中（由调用方在生成前检查），超过上限时抛出 409。
   * 同一 id 已存在时直接返回，供队列重试复用；名称与已有参考图重复时加序号。
   */
  async addGenerated(
    generationId: string,
    image: GeneratedReferenceImage,
  ): Promise<AddedGeneratedImage> {
    const existing = await this.imageRepository.findOne({ where: { id: image.id, generationId } })
    if (existing)
      return {
        id: existing.id,
        name: existing.name ?? image.name,
        storageKey: existing.storageKey,
        contentType: existing.contentType,
        sha256: existing.sha256,
      }
    const sniffed = sniffImage(image.bytes)
    if (!sniffed) throw validationFailed('Agent 返回的文件不是 PNG、JPEG 或 WebP 图片')
    const role = VideoReferenceRole.REFERENCE
    const references = await this.imageRepository.find({ where: { generationId, role } })
    if (references.length >= VIDEO_MAX_REFERENCE_IMAGES) throw this.tooMany()
    const name = dedupeReferenceName(
      image.name,
      new Set(references.flatMap(row => (row.name ? [row.name] : []))),
    )
    const storageKey = referenceImageStorageKey(generationId, image.id, sniffed.extension)
    await this.storage.put({ key: storageKey, body: image.bytes, contentType: sniffed.contentType })
    const file: StoredReferenceFile = {
      storageKey,
      contentType: sniffed.contentType,
      sha256: sha256(image.bytes),
    }
    await this.imageRepository.insert({
      id: image.id,
      generationId,
      role,
      name,
      assetId: null,
      origin: VideoReferenceOrigin.AI_GENERATED,
      ...file,
    })
    const rows = await this.imageRepository.find({ where: { generationId, role }, order: ORDER })
    if (rows.findIndex(row => row.id === image.id) >= VIDEO_MAX_REFERENCE_IMAGES) {
      await this.imageRepository.delete({ id: image.id, generationId })
      throw this.tooMany()
    }
    this.logger.log({ msg: '已加入素材拓展生成的参考图', generationId, imageId: image.id })
    return { id: image.id, name, ...file }
  }

  async rename(id: string, imageId: string, name: string): Promise<VideoReferenceImageSet> {
    await this.findGeneration(id)
    const result = await this.imageRepository.update(
      { id: imageId, generationId: id },
      { name: name || null },
    )
    if (!result.affected) throw BusinessException.notFound('参考图', imageId)
    this.logger.log({ msg: '已修改视频参考图名称', generationId: id, imageId })
    return this.getSet(id)
  }

  async remove(id: string, imageId: string): Promise<VideoReferenceImageSet> {
    await this.activity.assertIdle(await this.findGeneration(id))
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
    return this.renderImages(await this.listRows(generation.id))
  }

  /** 列表只对已有审核摘要的当前页任务批量读取，避免每个任务单独查询素材。 */
  async loadForRenderMany(ids: string[]): Promise<Map<string, RenderReferenceImages>> {
    if (!ids.length) return new Map()
    const rows = await this.imageRepository.find({
      where: { generationId: In(ids) },
      order: ORDER,
    })
    const groups = new Map(ids.map(id => [id, [] as VideoReferenceImageEntity[]]))
    for (const row of rows) groups.get(row.generationId)?.push(row)
    return new Map([...groups].map(([id, group]) => [id, this.renderImages(group)]))
  }

  /**
   * 参考图名称与素材来源只用于审核素材的说明，不进入渲染快照，改名或修改素材真实性不会让已有镜头请求失效。
   * 素材已不存在时只保留名称。素材拓展生成的参考图附上需求的名称、用途与提示词，需求已删除时只用参考图名称。
   */
  async loadNotes(generationId: string): Promise<Map<string, ReferenceImageNote>> {
    const rows = await this.listRows(generationId)
    const assetNotes = await this.assets.reviewNotes(
      rows.flatMap(row => (row.assetId ? [row.assetId] : [])),
    )
    const generatedIds = rows.flatMap(row =>
      row.origin === VideoReferenceOrigin.AI_GENERATED ? [row.id] : [],
    )
    const needs = generatedIds.length
      ? await this.needRepository.find({ where: { generationId, imageId: In(generatedIds) } })
      : []
    const needByImage = new Map(needs.map(need => [need.imageId, need]))
    return new Map(
      rows.flatMap(row => {
        const name = row.name?.trim()
        const asset = row.assetId ? assetNotes.get(row.assetId) : undefined
        const desc = asset?.description?.trim()
        const origins = [
          ...(row.origin === VideoReferenceOrigin.AI_GENERATED ? [AI_GENERATED_NOTE] : []),
          ...(asset
            ? [
                `来自素材库“${asset.name}”，${AUTHENTICITY_TEXT[asset.authenticity]}` +
                  (desc ? `，说明：${desc}` : ''),
              ]
            : []),
        ]
        const need = needByImage.get(row.id)
        const note: ReferenceImageNote = {
          ...(name && { name }),
          ...(origins.length && { origin: origins.join('；') }),
          ...(row.origin === VideoReferenceOrigin.AI_GENERATED && {
            generated: need
              ? { name: need.name, purpose: need.purpose, prompt: need.prompt }
              : { name: name || '素材拓展图片' },
          }),
        }
        return note.name || note.origin ? [[row.id, note] as const] : []
      }),
    )
  }

  private renderImages(rows: VideoReferenceImageEntity[]): RenderReferenceImages {
    const refOf = (row: VideoReferenceImageEntity): ClipImageRef => {
      const ref = imageRefOf(row.storageKey, row.sha256)
      if (!ref) throw new Error(`参考图信息不完整：${row.id}`)
      return ref
    }
    const firstFrame = latestFirstFrame(rows)
    const references = rows.filter(row => row.role === VideoReferenceRole.REFERENCE)
    return {
      ...(firstFrame ? { firstFrame: refOf(firstFrame), firstFrameId: firstFrame.id } : {}),
      references: references.map(refOf),
      ...(references.length && { referenceIds: references.map(row => row.id) }),
    }
  }

  private listRows(generationId: string): Promise<VideoReferenceImageEntity[]> {
    return this.imageRepository.find({ where: { generationId }, order: ORDER })
  }

  private async findGeneration(id: string): Promise<VideoGenerationEntity> {
    const exists = await this.generationRepository.findOne({ where: { id } })
    if (!exists) throw BusinessException.notFound('生成任务', id)
    return exists
  }

  private tooMany(): BusinessException {
    return BusinessException.invalidState(
      `参考图最多 ${VIDEO_MAX_REFERENCE_IMAGES} 张，请先删除不需要的参考图`,
    )
  }
}
