/**
 * @file 视频角色卡服务
 * @description 生成任务选用的角色卡：写脚本时经素材库服务读取角色最新设定与主图；脚本回写后把每个角色的主图加入本任务参考图（同一素材、同一名称已存在时复用，超过参考图上限时跳过并记录日志），再按名称给分镜补上人物资源（首帧起拍时第 1 段只用首帧图，不绑定），带任务状态与尝试次数条件回写。绑定失败只记录日志，不影响脚本结果，用户仍可手动关联。
 */
import { randomUUID } from 'crypto'
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoDraftSource,
  VideoGenerationStatus,
  VideoReferenceOrigin,
  VideoReferenceRole,
} from '@knowframe/shared'
import {
  AssetLibraryService,
  type CharacterBrief,
  type PickedAssetImage,
} from '@modules/asset/asset-library.service'
import { firstFrameLockedShots } from '../clips/shot-resources'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { draftRevisionBump } from '../studio/video-draft'
import { VideoDraftHistoryService } from '../studio/video-draft-history.service'
import { bindCharacterResources, type CharacterBinding } from './character-binding'

@Injectable()
export class VideoCharacterService {
  private readonly logger = new Logger(VideoCharacterService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoReferenceImageEntity)
    private readonly imageRepository: Repository<VideoReferenceImageEntity>,
    private readonly assets: AssetLibraryService,
    private readonly history: VideoDraftHistoryService,
  ) {}

  /** 写脚本时读取选用角色的最新设定；创建后改过的外观、服装等以这里为准 */
  async loadBriefs(generation: VideoGenerationEntity): Promise<CharacterBrief[]> {
    const ids = generation.characters?.map(character => character.id) ?? []
    return ids.length ? this.assets.characterBriefs(ids) : []
  }

  async bindQuietly(
    generationId: string,
    attempt: number,
    briefs: readonly CharacterBrief[],
  ): Promise<void> {
    try {
      await this.bind(generationId, attempt, briefs)
    } catch (error) {
      this.logger.warn({
        msg: '角色参考图自动绑定失败，可在分镜中手动关联',
        generationId,
        attempt,
        reason: error instanceof Error ? error.message : String(error),
      })
    }
  }

  private async bind(
    generationId: string,
    attempt: number,
    briefs: readonly CharacterBrief[],
  ): Promise<void> {
    const bindings: CharacterBinding[] = []
    for (const brief of briefs) {
      if (!brief.image) continue
      const imageId = await this.ensureReference(generationId, brief.name, brief.image)
      if (imageId) bindings.push({ name: brief.name, imageId })
    }
    if (!bindings.length) return
    const generation = await this.generationRepository.findOne({ where: { id: generationId } })
    if (
      !generation ||
      generation.attempt !== attempt ||
      generation.status !== VideoGenerationStatus.SCRIPTED
    )
      return
    const shots = bindCharacterResources(
      generation.shots,
      bindings,
      new Set(
        firstFrameLockedShots(generation.shots, generation.clipSplitMode, generation.clipGuideMode),
      ),
    )
    if (shots === generation.shots) return
    const update = await this.generationRepository.update(
      { id: generationId, attempt, status: VideoGenerationStatus.SCRIPTED },
      { shots: [...shots], ...draftRevisionBump(generation, { shots: [...shots] }) },
    )
    this.logger.log({
      msg: '已按角色名称绑定分镜资源',
      generationId,
      attempt,
      characters: bindings.map(binding => binding.name),
      applied: Boolean(update.affected),
    })
    if (update.affected) await this.history.record(generationId, VideoDraftSource.CHARACTER)
  }

  /** 同一素材以同一名称加入过时复用，重新写脚本不会重复加入 */
  private async ensureReference(
    generationId: string,
    name: string,
    image: PickedAssetImage,
  ): Promise<string | null> {
    const role = VideoReferenceRole.REFERENCE
    const rows = await this.imageRepository.find({ where: { generationId, role } })
    const existing = rows.find(row => row.assetId === image.id && row.name === name)
    if (existing) return existing.id
    if (rows.length >= VIDEO_MAX_REFERENCE_IMAGES) {
      this.logger.warn({
        msg: '参考图已达上限，跳过角色主图',
        generationId,
        character: name,
        limit: VIDEO_MAX_REFERENCE_IMAGES,
      })
      return null
    }
    const id = randomUUID()
    await this.imageRepository.insert({
      id,
      generationId,
      role,
      name,
      assetId: image.id,
      origin: VideoReferenceOrigin.ASSET,
      storageKey: image.storageKey,
      contentType: image.contentType,
      sha256: image.sha256,
    })
    await this.assets.recordUse(image.id)
    this.logger.log({ msg: '已加入角色主图为参考图', generationId, imageId: id, assetId: image.id })
    return id
  }
}
