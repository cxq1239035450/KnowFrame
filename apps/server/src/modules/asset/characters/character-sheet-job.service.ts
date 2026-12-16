/**
 * @file 角色设定图生成执行服务
 * @description 执行 character-sheets 队列任务：只处理版本号仍与任务一致的生成，过期任务把本轮未完成的记录标记为已取代后跳过；读取角色设定、已确认的设定图（修改意见针对它）与其余已有图片作为参考，调用 Agent 生成一张设定图，校验后经素材库服务存入（标注为 AI 生成）并带状态条件登记到角色图片。失败时把错误抛给队列重试，重试耗尽后由处理器调用 markFailed 标记失败。不自动确认生成结果。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { AssetAuthenticity, AssetSource, CharacterImageStatus } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import type { ImageAsset } from '@integrations/integration.types'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sniffImage } from '@utils/image.util'
import { AssetLibraryService } from '../asset-library.service'
import { CharacterImageEntity } from '../entities/character-image.entity'
import { CharacterEntity } from '../entities/character.entity'
import {
  type CharacterSheetJobData,
  type CharacterSheetJobResult,
  characterDescriptionOf,
  errorMessageOf,
} from './character-sheet.jobs'
import { CHARACTER_ASSET_TAG } from './character-library.service'
import { usableImages } from './character.mapper'

const UNFINISHED = In([CharacterImageStatus.PENDING, CharacterImageStatus.RUNNING])

/** 与 Agent 接入层一次最多使用的参考图数量一致 */
const MAX_REFERENCES = 3

@Injectable()
export class CharacterSheetJobService {
  private readonly logger = new Logger(CharacterSheetJobService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(CharacterEntity)
    private readonly characters: Repository<CharacterEntity>,
    @InjectRepository(CharacterImageEntity)
    private readonly images: Repository<CharacterImageEntity>,
    private readonly assets: AssetLibraryService,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    config: ConfigService<Env, true>,
  ) {
    this.timeoutMs = config.get('PRODUCT_VIEW_TIMEOUT_MS', { infer: true })
  }

  async run(data: CharacterSheetJobData, jobId: string): Promise<CharacterSheetJobResult> {
    const { characterId, round } = data
    const skipped: CharacterSheetJobResult = { characterId, skipped: true, imageId: null }
    const character = await this.characters.findOne({ where: { id: characterId } })
    if (!character || character.sheetRound !== round) {
      this.logger.warn({ msg: '跳过过期的角色设定图任务', characterId, round })
      await this.markFailed(data, new Error('已被新的设定图生成取代'))
      return skipped
    }
    const item = await this.images.findOne({ where: { characterId, round, status: UNFINISHED } })
    if (!item) return skipped
    await this.images.update(
      { id: item.id, status: CharacterImageStatus.PENDING },
      { status: CharacterImageStatus.RUNNING },
    )

    const others = usableImages(await this.images.find({ where: { characterId } }))
    const previousSheet = character.confirmedSheetAssetId
      ? await this.readAsset(character.confirmedSheetAssetId, characterId)
      : undefined
    const referenceImages: ImageAsset[] = []
    for (const image of others) {
      if (referenceImages.length >= MAX_REFERENCES) break
      if (!image.assetId || image.assetId === character.confirmedSheetAssetId) continue
      const asset = await this.readAsset(image.assetId, characterId)
      if (asset) referenceImages.push(asset)
    }

    const result = await this.agent.generateCharacterSheet({
      idempotencyKey: jobId,
      characterDescription: characterDescriptionOf(character),
      referenceImages,
      previousSheet: previousSheet ?? undefined,
      note: item.note ?? undefined,
      timeoutMs: this.timeoutMs,
    })
    if (!sniffImage(result.image.bytes)) {
      await this.images.update(
        { id: item.id, status: UNFINISHED },
        {
          status: CharacterImageStatus.FAILED,
          error: 'Agent 返回的文件不是 PNG、JPEG 或 WebP 图片',
        },
      )
      return skipped
    }
    const { asset } = await this.assets.collect({
      bytes: result.image.bytes,
      source: AssetSource.CHARACTER_VIEW,
      sourceGenerationId: null,
      sourceRef: characterId,
      defaultName: `${character.name} 设定图 第 ${round} 版`,
      tags: [CHARACTER_ASSET_TAG],
      authenticity: AssetAuthenticity.AI_GENERATED,
    })
    const update = await this.images.update(
      { id: item.id, status: UNFINISHED },
      {
        status: CharacterImageStatus.SUCCEEDED,
        assetId: asset.id,
        engine: result.engine,
        error: null,
      },
    )
    this.logger.log({
      msg: '角色设定图生成完成',
      characterId,
      round,
      engine: result.engine,
      durationMs: result.durationMs,
      assetId: asset.id,
      stored: Boolean(update.affected),
    })
    return { characterId, skipped: false, imageId: update.affected ? item.id : null }
  }

  /** 重试耗尽或任务过期：把本轮仍未完成的记录标记为失败 */
  async markFailed(data: CharacterSheetJobData, error: unknown): Promise<void> {
    await this.images.update(
      { characterId: data.characterId, round: data.round, status: UNFINISHED },
      { status: CharacterImageStatus.FAILED, error: errorMessageOf(error) },
    )
  }

  /** 素材已归档或文件缺失时不作为参考，不阻止生成 */
  private async readAsset(assetId: string, characterId: string): Promise<ImageAsset | null> {
    try {
      const picked = await this.assets.pickImage(assetId)
      const bytes = await this.storage.get(picked.storageKey)
      const sniffed = bytes ? sniffImage(bytes) : null
      if (bytes && sniffed) return { bytes, extension: sniffed.extension }
    } catch (error) {
      this.logger.warn({
        msg: '角色图片无法作为设定图参考，已跳过',
        characterId,
        assetId,
        reason: errorMessageOf(error),
      })
    }
    return null
  }
}
