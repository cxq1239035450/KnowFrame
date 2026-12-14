/**
 * @file 素材库服务
 * @description 工作空间素材库的上传、列表筛选、修改与归档、读取图片，以及供视频模块使用的手动存入（参考图、三视图）、取用为参考图和读取审核说明。同一工作空间内按内容 sha256 去重，重复存入返回已有素材（已归档的恢复）。不依赖其他业务模块：调用方只交来图片字节与来源说明，取用时拿到存储位置自行登记。
 */
import { randomUUID } from 'crypto'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { And, ILike, In, type FindOptionsWhere, Repository } from 'typeorm'
import {
  ASSET_MAX_UPLOAD_BYTES,
  type Asset,
  type AssetListQuery,
  AssetAuthenticity,
  AssetKind,
  AssetSource,
  AssetStatus,
  ErrorCode,
  type PageResult,
  type SaveAssetResult,
  type UpdateAssetRequest,
  type UploadAssetRequest,
  VIDEO_MAX_IMAGE_BYTES,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { isUniqueViolation } from '@utils/db-error.util'
import { sha256 } from '@utils/hash.util'
import { readImageSize, sniffImage } from '@utils/image.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { assetSearchText, likePattern, toAsset } from './asset.mapper'
import { AssetEntity } from './entities/asset.entity'

/** 三视图设定图允许达到 Agent 生图的 20 MB 上限，上传沿用参考图限制 */
const MAX_COLLECT_BYTES = 20 * 1024 * 1024

/** multer 解析出的上传文件中本服务用到的部分 */
export interface UploadedAssetImage {
  buffer: Buffer
  size: number
}

/** 视频模块手动存入素材库时交来的图片与来源 */
export interface CollectAssetInput {
  bytes: Buffer
  source: typeof AssetSource.REFERENCE_IMAGE | typeof AssetSource.PRODUCT_VIEW
  sourceGenerationId: string
  sourceRef: string
  /** 调用方给出的默认名称，用户填写的名称优先 */
  defaultName: string
  name?: string
  description?: string
  tags?: string[]
  authenticity: AssetAuthenticity
}

/** 取用为参考图时需要的存储信息；文件不再改动，可直接引用同一 key */
export interface PickedAssetImage {
  id: string
  name: string
  storageKey: string
  contentType: string
  sha256: string
}

/** 交给审核 Agent 的素材说明，不含存储位置 */
export interface AssetReviewNote {
  name: string
  authenticity: AssetAuthenticity
  description: string
}

export interface AssetMedia {
  key: string
  contentType: string
  size: number
}

interface SaveInput {
  bytes: Buffer
  limit: number
  source: AssetSource
  sourceGenerationId: string | null
  sourceRef: string | null
  name: string
  description: string
  tags: string[]
  authenticity: AssetAuthenticity
}

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

const megabytes = (bytes: number): number => bytes / 1024 / 1024

export function assetStorageKey(workspaceId: string, digest: string, ext: string): string {
  return `assets/${workspaceId}/${digest}.${ext}`
}

@Injectable()
export class AssetLibraryService {
  private readonly logger = new Logger(AssetLibraryService.name)

  constructor(
    @InjectRepository(AssetEntity) private readonly repository: Repository<AssetEntity>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async list(query: AssetListQuery): Promise<PageResult<Asset>> {
    const where: FindOptionsWhere<AssetEntity> = { status: query.status }
    if (query.authenticity) where.authenticity = query.authenticity
    if (query.source) where.source = query.source
    const patterns = [
      ...(query.keyword ? [likePattern(query.keyword)] : []),
      ...(query.tag ? [likePattern(`#${query.tag}#`)] : []),
    ]
    if (patterns.length) where.searchText = And(...patterns.map(pattern => ILike(pattern)))
    const [rows, total] = await this.repository.findAndCount({
      where,
      order: { updatedAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(rows.map(toAsset), total, query)
  }

  async get(id: string): Promise<Asset> {
    return toAsset(await this.findOrFail(id))
  }

  async upload(
    image: UploadedAssetImage | undefined,
    input: UploadAssetRequest,
  ): Promise<SaveAssetResult> {
    if (!image || image.size === 0) throw validationFailed('请上传图片')
    return this.save({
      bytes: image.buffer,
      limit: ASSET_MAX_UPLOAD_BYTES,
      source: AssetSource.UPLOAD,
      sourceGenerationId: null,
      sourceRef: null,
      name: input.name ?? '未命名素材',
      description: input.description ?? '',
      tags: input.tags ?? [],
      authenticity: input.authenticity ?? AssetAuthenticity.UNKNOWN,
    })
  }

  async update(id: string, input: UpdateAssetRequest): Promise<Asset> {
    const row = await this.findOrFail(id)
    const name = input.name ?? row.name
    const description = input.description ?? row.description
    const tags = input.tags ?? row.tags
    await this.repository.update(
      { id },
      {
        name,
        description,
        tags,
        searchText: assetSearchText(name, description, tags),
        ...(input.authenticity && { authenticity: input.authenticity }),
        ...(input.status && { status: input.status }),
      },
    )
    this.logger.log({ msg: '已修改素材', assetId: id, status: input.status })
    return this.get(id)
  }

  async getMedia(id: string): Promise<AssetMedia> {
    const row = await this.findOrFail(id)
    const stat = await this.storage.stat(row.storageKey)
    if (!stat) throw BusinessException.notFound('素材文件', id)
    return { key: row.storageKey, contentType: row.contentType, size: stat.size }
  }

  /** 视频模块手动存入参考图或三视图；用户填写的名称、描述、标签优先 */
  collect(input: CollectAssetInput): Promise<SaveAssetResult> {
    return this.save({
      bytes: input.bytes,
      limit: MAX_COLLECT_BYTES,
      source: input.source,
      sourceGenerationId: input.sourceGenerationId,
      sourceRef: input.sourceRef,
      name: input.name ?? input.defaultName,
      description: input.description ?? '',
      tags: input.tags ?? [],
      authenticity: input.authenticity,
    })
  }

  /** 取用一张未归档、不超过参考图大小上限的图片 */
  async pickImage(id: string): Promise<PickedAssetImage> {
    const row = await this.findOrFail(id)
    if (row.status !== AssetStatus.ACTIVE)
      throw BusinessException.invalidState('素材已归档，请先在素材库恢复')
    if (row.kind !== AssetKind.IMAGE) throw validationFailed('只有图片素材可以作为参考图')
    if (row.bytes > VIDEO_MAX_IMAGE_BYTES)
      throw validationFailed(
        `素材超过 ${megabytes(VIDEO_MAX_IMAGE_BYTES)} MB，不能作为参考图，请压缩后重新上传`,
      )
    return {
      id: row.id,
      name: row.name,
      storageKey: row.storageKey,
      contentType: row.contentType,
      sha256: row.sha256,
    }
  }

  /** 记录一次取用；计数只用于排序与展示，失败不影响取用 */
  async recordUse(id: string): Promise<void> {
    try {
      await this.repository.increment({ id }, 'usageCount', 1)
      await this.repository.update({ id }, { lastUsedAt: new Date() })
    } catch (error) {
      this.logger.warn({
        msg: '素材取用次数更新失败',
        assetId: id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /** 审核素材时说明参考图来自哪张素材、是否实拍；已不存在的素材不返回 */
  async reviewNotes(ids: readonly string[]): Promise<Map<string, AssetReviewNote>> {
    if (!ids.length) return new Map()
    const rows = await this.repository.find({ where: { id: In([...new Set(ids)]) } })
    return new Map(
      rows.map(row => [
        row.id,
        { name: row.name, authenticity: row.authenticity, description: row.description },
      ]),
    )
  }

  private async save(input: SaveInput): Promise<SaveAssetResult> {
    const { bytes, limit } = input
    if (bytes.length > limit) throw validationFailed(`图片不能超过 ${megabytes(limit)} MB`)
    const sniffed = sniffImage(bytes)
    if (!sniffed) throw validationFailed('图片只支持 PNG、JPEG、WebP')
    const owner = currentWorkspaceId()
    if (!owner) throw BusinessException.invalidState('请先选择企业工作空间')
    const digest = sha256(bytes)
    const existing = await this.repository.findOne({ where: { sha256: digest } })
    if (existing) return { asset: toAsset(await this.restore(existing)), created: false }

    const storageKey = assetStorageKey(owner, digest, sniffed.extension)
    await this.storage.put({ key: storageKey, body: bytes, contentType: sniffed.contentType })
    const size = readImageSize(bytes)
    const id = randomUUID()
    try {
      await this.repository.insert({
        id,
        kind: AssetKind.IMAGE,
        name: input.name,
        description: input.description,
        tags: input.tags,
        searchText: assetSearchText(input.name, input.description, input.tags),
        authenticity: input.authenticity,
        source: input.source,
        sourceGenerationId: input.sourceGenerationId,
        sourceRef: input.sourceRef,
        status: AssetStatus.ACTIVE,
        storageKey,
        contentType: sniffed.contentType,
        bytes: bytes.length,
        sha256: digest,
        width: size?.width ?? null,
        height: size?.height ?? null,
        usageCount: 0,
        lastUsedAt: null,
      })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const raced = await this.repository.findOne({ where: { sha256: digest } })
      if (!raced) throw error
      return { asset: toAsset(await this.restore(raced)), created: false }
    }
    this.logger.log({ msg: '已存入素材', assetId: id, source: input.source })
    return { asset: toAsset(await this.findOrFail(id)), created: true }
  }

  private async restore(row: AssetEntity): Promise<AssetEntity> {
    if (row.status === AssetStatus.ACTIVE) return row
    await this.repository.update({ id: row.id }, { status: AssetStatus.ACTIVE })
    this.logger.log({ msg: '重复存入已归档素材，已恢复', assetId: row.id })
    return this.findOrFail(row.id)
  }

  private async findOrFail(id: string): Promise<AssetEntity> {
    const row = await this.repository.findOne({ where: { id } })
    if (!row) throw BusinessException.notFound('素材', id)
    return row
  }
}
