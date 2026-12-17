/**
 * @file 素材库服务
 * @description 工作空间素材库的上传（图片、背景音乐）、按类型列表筛选、修改与归档、读取媒体，以及供视频模块使用的手动存入（参考图、三视图）、取用为参考图、取用为配乐、读取审核说明和读取角色卡（列出可选用的角色名称供对话创建脚本时挑选，创建任务时校验选用的角色并取名称快照，写脚本时读取角色设定与绑定用的主图；角色卡存入的设定图也经这里存入）。同一工作空间内按内容 sha256 去重，重复存入返回已有素材（已归档的恢复）。背景音乐按文件签名识别格式，时长经媒体探测接入层读取，探测失败时记为未知、不阻止上传。不依赖其他业务模块：调用方只交来文件字节与来源说明，取用时拿到存储位置自行读取。
 */
import { randomUUID } from 'crypto'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { And, ILike, In, type FindOptionsWhere, Repository } from 'typeorm'
import {
  ASSET_MAX_AUDIO_UPLOAD_BYTES,
  ASSET_MAX_UPLOAD_BYTES,
  type Asset,
  type AssetListQuery,
  AssetAuthenticity,
  AssetKind,
  AssetSource,
  AssetStatus,
  CharacterImageStatus,
  CharacterStatus,
  ErrorCode,
  type PageResult,
  type SaveAssetResult,
  type UpdateAssetRequest,
  type UploadAssetRequest,
  type UploadAudioAssetRequest,
  VIDEO_MAX_IMAGE_BYTES,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import {
  MEDIA_PROBE_PORT,
  type AudioProbeResult,
  type MediaProbePort,
} from '@integrations/media-probe/media-probe.port'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { type AudioExtension, audioExtensionOf, sniffAudio } from '@utils/audio.util'
import { isUniqueViolation } from '@utils/db-error.util'
import { sha256 } from '@utils/hash.util'
import { readImageSize, sniffImage } from '@utils/image.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { assetSearchText, likePattern, toAsset } from './asset.mapper'
import { AssetEntity } from './entities/asset.entity'
import { CharacterImageEntity } from './entities/character-image.entity'
import { CharacterEntity } from './entities/character.entity'

/** 三视图设定图允许达到 Agent 生图的 20 MB 上限，上传沿用参考图限制 */
const MAX_COLLECT_BYTES = 20 * 1024 * 1024

/** multer 解析出的上传文件中本服务用到的部分 */
export interface UploadedAssetFile {
  buffer: Buffer
  size: number
}
export type UploadedAssetImage = UploadedAssetFile

/** 视频模块手动存入或角色卡生成设定图后存入素材库时交来的图片与来源 */
export interface CollectAssetInput {
  bytes: Buffer
  source:
    | typeof AssetSource.REFERENCE_IMAGE
    | typeof AssetSource.PRODUCT_VIEW
    | typeof AssetSource.CHARACTER_VIEW
  /** 来自生成任务时为任务 id；角色设定图为 null */
  sourceGenerationId: string | null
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

/** 取用为配乐时需要的存储信息；调用方按 storageKey 自行读取文件 */
export interface PickedAssetAudio {
  id: string
  name: string
  storageKey: string
  contentType: string
  extension: AudioExtension
  durationSec: number | null
  licenseNote: string
}

/** 创建生成任务时选用角色的名称快照 */
export interface PickedCharacter {
  id: string
  name: string
}

/** 写脚本时注入提示词、绑定参考图的角色设定 */
export interface CharacterBrief {
  id: string
  name: string
  appearance: string
  wardrobe: string
  personality: string
  speakingTone: string
  /** 绑定为参考图的主图：已确认的设定图优先，否则按排序第一张仍可取用的图片；没有时为 null */
  image: PickedAssetImage | null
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

/** 已按文件签名确认的文件，写入素材表时的类型相关字段 */
interface CheckedFile {
  kind: AssetKind
  extension: string
  contentType: string
  width: number | null
  height: number | null
  durationSec: number | null
  licenseNote: string | null
}

interface SaveInput {
  bytes: Buffer
  file: CheckedFile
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

function checkImage(bytes: Buffer, limit: number): CheckedFile {
  if (bytes.length > limit) throw validationFailed(`图片不能超过 ${megabytes(limit)} MB`)
  const sniffed = sniffImage(bytes)
  if (!sniffed) throw validationFailed('图片只支持 PNG、JPEG、WebP')
  const size = readImageSize(bytes)
  return {
    kind: AssetKind.IMAGE,
    extension: sniffed.extension,
    contentType: sniffed.contentType,
    width: size?.width ?? null,
    height: size?.height ?? null,
    durationSec: null,
    licenseNote: null,
  }
}

@Injectable()
export class AssetLibraryService {
  private readonly logger = new Logger(AssetLibraryService.name)

  constructor(
    @InjectRepository(AssetEntity) private readonly repository: Repository<AssetEntity>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(MEDIA_PROBE_PORT) private readonly probe: MediaProbePort,
    @InjectRepository(CharacterEntity)
    private readonly characterRepository: Repository<CharacterEntity>,
    @InjectRepository(CharacterImageEntity)
    private readonly characterImageRepository: Repository<CharacterImageEntity>,
  ) {}

  async list(query: AssetListQuery): Promise<PageResult<Asset>> {
    const where: FindOptionsWhere<AssetEntity> = { kind: query.kind, status: query.status }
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
    image: UploadedAssetFile | undefined,
    input: UploadAssetRequest,
  ): Promise<SaveAssetResult> {
    if (!image || image.size === 0) throw validationFailed('请上传图片')
    return this.save({
      bytes: image.buffer,
      file: checkImage(image.buffer, ASSET_MAX_UPLOAD_BYTES),
      source: AssetSource.UPLOAD,
      sourceGenerationId: null,
      sourceRef: null,
      name: input.name ?? '未命名素材',
      description: input.description ?? '',
      tags: input.tags ?? [],
      authenticity: input.authenticity ?? AssetAuthenticity.UNKNOWN,
    })
  }

  /** 上传背景音乐：按文件签名识别格式，探测时长；文件里没有音轨时拒收 */
  async uploadAudio(
    audio: UploadedAssetFile | undefined,
    input: UploadAudioAssetRequest,
  ): Promise<SaveAssetResult> {
    if (!audio || audio.size === 0) throw validationFailed('请上传音频文件')
    const bytes = audio.buffer
    if (bytes.length > ASSET_MAX_AUDIO_UPLOAD_BYTES)
      throw validationFailed(`音频不能超过 ${megabytes(ASSET_MAX_AUDIO_UPLOAD_BYTES)} MB`)
    const sniffed = sniffAudio(bytes)
    if (!sniffed) throw validationFailed('音频只支持 MP3、M4A、WAV、Ogg')
    const probed = await this.probeAudio(bytes, sniffed.extension)
    if (probed && !probed.hasAudio) throw validationFailed('文件中没有音轨')
    return this.save({
      bytes,
      file: {
        kind: AssetKind.AUDIO,
        extension: sniffed.extension,
        contentType: sniffed.contentType,
        width: null,
        height: null,
        durationSec: probed?.durationSec ?? null,
        licenseNote: input.licenseNote,
      },
      source: AssetSource.UPLOAD,
      sourceGenerationId: null,
      sourceRef: null,
      name: input.name ?? '未命名音乐',
      description: input.description ?? '',
      tags: input.tags ?? [],
      authenticity: AssetAuthenticity.UNKNOWN,
    })
  }

  async update(id: string, input: UpdateAssetRequest): Promise<Asset> {
    const row = await this.findOrFail(id)
    if (input.licenseNote !== undefined && row.kind !== AssetKind.AUDIO)
      throw validationFailed('只有音频素材需要填写授权说明')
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
        ...(input.licenseNote !== undefined && { licenseNote: input.licenseNote }),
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
      file: checkImage(input.bytes, MAX_COLLECT_BYTES),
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
    const row = await this.findActive(id)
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

  /** 取用一首未归档的背景音乐作为成片配乐 */
  async pickAudio(id: string): Promise<PickedAssetAudio> {
    const row = await this.findActive(id)
    const extension = audioExtensionOf(row.storageKey)
    if (row.kind !== AssetKind.AUDIO || !extension)
      throw validationFailed('只有音频素材可以作为配乐')
    return {
      id: row.id,
      name: row.name,
      storageKey: row.storageKey,
      contentType: row.contentType,
      extension,
      durationSec: row.durationSec,
      licenseNote: row.licenseNote ?? '',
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

  /** 可选用（未归档）的角色 id 与名称，最近更新的在前 */
  async listActiveCharacters(limit: number): Promise<PickedCharacter[]> {
    const rows = await this.characterRepository.find({
      where: { status: CharacterStatus.ACTIVE },
      order: { updatedAt: 'DESC', id: 'DESC' },
      take: limit,
    })
    return rows.map(row => ({ id: row.id, name: row.name }))
  }

  /** 按选择顺序校验角色存在且未归档，返回名称快照 */
  async pickCharacters(ids: readonly string[]): Promise<PickedCharacter[]> {
    if (!ids.length) return []
    const rows = await this.characterRepository.find({ where: { id: In([...new Set(ids)]) } })
    const byId = new Map(rows.map(row => [row.id, row]))
    return ids.map(id => {
      const row = byId.get(id)
      if (!row) throw BusinessException.notFound('角色', id)
      if (row.status !== CharacterStatus.ACTIVE)
        throw BusinessException.invalidState(`角色“${row.name}”已归档，请先在角色库恢复`)
      return { id: row.id, name: row.name }
    })
  }

  /**
   * 写脚本时读取角色的最新设定，按传入顺序返回；创建后被归档的角色照常返回（已选用的任务不受影响），已不存在的跳过。
   * 主图依次尝试已确认的设定图与按排序的其余图片，素材已归档或超过参考图大小上限的跳过。
   */
  async characterBriefs(ids: readonly string[]): Promise<CharacterBrief[]> {
    if (!ids.length) return []
    const unique = [...new Set(ids)]
    const [rows, images] = await Promise.all([
      this.characterRepository.find({ where: { id: In(unique) } }),
      this.characterImageRepository.find({
        where: { characterId: In(unique), status: CharacterImageStatus.SUCCEEDED },
        order: { sortOrder: 'ASC', createdAt: 'ASC' },
      }),
    ])
    const byId = new Map(rows.map(row => [row.id, row]))
    const briefs: CharacterBrief[] = []
    for (const id of unique) {
      const row = byId.get(id)
      if (!row) continue
      const assetIds = images.flatMap(image =>
        image.characterId === id && image.assetId ? [image.assetId] : [],
      )
      const candidates = [
        ...new Set([
          ...(row.confirmedSheetAssetId ? [row.confirmedSheetAssetId] : []),
          ...assetIds,
        ]),
      ]
      briefs.push({
        id: row.id,
        name: row.name,
        appearance: row.appearance,
        wardrobe: row.wardrobe,
        personality: row.personality,
        speakingTone: row.speakingTone,
        image: await this.firstPickable(candidates),
      })
    }
    return briefs
  }

  private async firstPickable(assetIds: readonly string[]): Promise<PickedAssetImage | null> {
    for (const assetId of assetIds) {
      try {
        return await this.pickImage(assetId)
      } catch (error) {
        if (!(error instanceof BusinessException)) throw error
      }
    }
    return null
  }

  /** 时长只用于展示与挑选，探测失败（如本机没有 ffprobe）时记为未知，不阻止上传 */
  private async probeAudio(bytes: Buffer, extension: string): Promise<AudioProbeResult | null> {
    try {
      return await this.probe.probeAudio({ bytes, extension })
    } catch (error) {
      this.logger.warn({
        msg: '背景音乐时长探测失败，按时长未知存入',
        engine: this.probe.engine.id,
        error: error instanceof Error ? error.message : String(error),
      })
      return null
    }
  }

  private async save(input: SaveInput): Promise<SaveAssetResult> {
    const { bytes, file } = input
    const owner = currentWorkspaceId()
    if (!owner) throw BusinessException.invalidState('请先选择企业工作空间')
    const digest = sha256(bytes)
    const existing = await this.repository.findOne({ where: { sha256: digest } })
    if (existing) return { asset: toAsset(await this.restore(existing)), created: false }

    const storageKey = assetStorageKey(owner, digest, file.extension)
    await this.storage.put({ key: storageKey, body: bytes, contentType: file.contentType })
    const id = randomUUID()
    try {
      await this.repository.insert({
        id,
        kind: file.kind,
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
        contentType: file.contentType,
        bytes: bytes.length,
        sha256: digest,
        width: file.width,
        height: file.height,
        durationSec: file.durationSec,
        licenseNote: file.licenseNote,
        usageCount: 0,
        lastUsedAt: null,
      })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const raced = await this.repository.findOne({ where: { sha256: digest } })
      if (!raced) throw error
      return { asset: toAsset(await this.restore(raced)), created: false }
    }
    this.logger.log({ msg: '已存入素材', assetId: id, kind: file.kind, source: input.source })
    return { asset: toAsset(await this.findOrFail(id)), created: true }
  }

  private async restore(row: AssetEntity): Promise<AssetEntity> {
    if (row.status === AssetStatus.ACTIVE) return row
    await this.repository.update({ id: row.id }, { status: AssetStatus.ACTIVE })
    this.logger.log({ msg: '重复存入已归档素材，已恢复', assetId: row.id })
    return this.findOrFail(row.id)
  }

  private async findActive(id: string): Promise<AssetEntity> {
    const row = await this.findOrFail(id)
    if (row.status !== AssetStatus.ACTIVE)
      throw BusinessException.invalidState('素材已归档，请先在素材库恢复')
    return row
  }

  private async findOrFail(id: string): Promise<AssetEntity> {
    const row = await this.repository.findOne({ where: { id } })
    if (!row) throw BusinessException.notFound('素材', id)
    return row
  }
}
