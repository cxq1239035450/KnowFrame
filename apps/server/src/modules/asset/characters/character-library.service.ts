/**
 * @file 角色卡服务
 * @description 角色卡的列表、详情、创建与修改（可用角色名称在工作空间内唯一，归档后可重名，恢复时重新检查）、图片管理（上传或从素材库选取，文件经素材库服务存入；调整用途与顺序；删除只删角色中的记录，素材保留，删除已确认的设定图时清空确认）、提交 Agent 生成设定图与确认设定图。生成先带版本号条件把角色的设定图版本号加 1 并登记待生成记录，提交后才投递队列；旧轮次未完成的记录标记为已取代。不读取视频生成任务。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { type FindOptionsWhere, ILike, In, Repository } from 'typeorm'
import {
  type AddCharacterImageFromAssetRequest,
  type Character,
  CHARACTER_MAX_IMAGES,
  CharacterImageOrigin,
  CharacterImageRole,
  CharacterImageStatus,
  type CharacterListQuery,
  CharacterStatus,
  type ConfirmCharacterSheetRequest,
  type CreateCharacterRequest,
  type GenerateCharacterSheetRequest,
  type PageResult,
  type UpdateCharacterImageRequest,
  type UpdateCharacterRequest,
  type UploadCharacterImageRequest,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { isUniqueViolation } from '@utils/db-error.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { AssetLibraryService, type UploadedAssetFile } from '../asset-library.service'
import { likePattern } from '../asset.mapper'
import { CharacterImageEntity } from '../entities/character-image.entity'
import { CharacterEntity } from '../entities/character.entity'
import {
  CHARACTER_SHEET_ATTEMPTS,
  characterSheetJobId,
  errorMessageOf,
  LIVE_JOB_STATES,
} from './character-sheet.jobs'
import { isUnfinished, latestGenerated, toCharacter, usableImages } from './character.mapper'

const UNFINISHED = In([CharacterImageStatus.PENDING, CharacterImageStatus.RUNNING])

const ROLE_LABELS: Record<CharacterImageRole, string> = {
  [CharacterImageRole.SHEET]: '设定图',
  [CharacterImageRole.FRONT]: '正面',
  [CharacterImageRole.SIDE]: '侧面',
  [CharacterImageRole.BACK]: '背面',
  [CharacterImageRole.EXTRA]: '参考图',
}

/** 角色图片存入素材库时附加的标签，便于在素材库中找到 */
export const CHARACTER_ASSET_TAG = '角色'

const CONFLICT_MESSAGE = '角色已被其他操作修改，请刷新后重试'

function nextSortOrder(rows: readonly CharacterImageEntity[]): number {
  return rows.reduce((max, row) => Math.max(max, row.sortOrder + 1), 0)
}

@Injectable()
export class CharacterLibraryService {
  private readonly logger = new Logger(CharacterLibraryService.name)

  constructor(
    @InjectRepository(CharacterEntity)
    private readonly characters: Repository<CharacterEntity>,
    @InjectRepository(CharacterImageEntity)
    private readonly images: Repository<CharacterImageEntity>,
    private readonly assets: AssetLibraryService,
    @InjectQueue(QueueName.CHARACTER_SHEETS) private readonly queue: Queue,
  ) {}

  async list(query: CharacterListQuery): Promise<PageResult<Character>> {
    const where: FindOptionsWhere<CharacterEntity> = { status: query.status }
    if (query.keyword) where.name = ILike(likePattern(query.keyword))
    const [rows, total] = await this.characters.findAndCount({
      where,
      order: { updatedAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    const images = rows.length
      ? await this.images.find({ where: { characterId: In(rows.map(row => row.id)) } })
      : []
    const items = await Promise.all(
      rows.map(row =>
        this.toDto(
          row,
          images.filter(image => image.characterId === row.id),
        ),
      ),
    )
    return toPageResult(items, total, query)
  }

  async get(id: string): Promise<Character> {
    const row = await this.findOrFail(id)
    return this.toDto(row, await this.images.find({ where: { characterId: id } }))
  }

  async create(input: CreateCharacterRequest): Promise<Character> {
    await this.assertNameFree(input.name)
    const id = randomUUID()
    try {
      await this.characters.insert({
        id,
        name: input.name,
        appearance: input.appearance,
        wardrobe: input.wardrobe,
        personality: input.personality,
        speakingTone: input.speakingTone,
        voiceId: null,
        status: CharacterStatus.ACTIVE,
        sheetRound: 0,
        confirmedSheetAssetId: null,
      })
    } catch (error) {
      if (isUniqueViolation(error)) throw this.nameTaken(input.name)
      throw error
    }
    this.logger.log({ msg: '已创建角色', characterId: id })
    return this.get(id)
  }

  /** 改名或恢复归档时重新检查重名；归档不影响已选用该角色的生成任务 */
  async update(id: string, input: UpdateCharacterRequest): Promise<Character> {
    const row = await this.findOrFail(id)
    const name = input.name ?? row.name
    const status = input.status ?? row.status
    if (status === CharacterStatus.ACTIVE && (name !== row.name || row.status !== status))
      await this.assertNameFree(name, id)
    try {
      await this.characters.update(
        { id },
        {
          name,
          status,
          ...(input.appearance !== undefined && { appearance: input.appearance }),
          ...(input.wardrobe !== undefined && { wardrobe: input.wardrobe }),
          ...(input.personality !== undefined && { personality: input.personality }),
          ...(input.speakingTone !== undefined && { speakingTone: input.speakingTone }),
          ...(input.voiceId !== undefined && { voiceId: input.voiceId }),
        },
      )
    } catch (error) {
      if (isUniqueViolation(error)) throw this.nameTaken(name)
      throw error
    }
    this.logger.log({ msg: '已修改角色', characterId: id, status })
    return this.get(id)
  }

  /** 上传图片：文件存入素材库（同内容去重），再登记为角色图片 */
  async uploadImage(
    id: string,
    image: UploadedAssetFile | undefined,
    input: UploadCharacterImageRequest,
  ): Promise<Character> {
    const character = await this.findActive(id)
    await this.assertCapacity(id)
    const { asset } = await this.assets.upload(image, {
      name: `${character.name} ${ROLE_LABELS[input.role]}`,
      tags: [CHARACTER_ASSET_TAG],
      authenticity: input.authenticity,
    })
    return this.attachAsset(character, asset.id, input.role, CharacterImageOrigin.UPLOAD)
  }

  async addFromAsset(id: string, input: AddCharacterImageFromAssetRequest): Promise<Character> {
    const character = await this.findActive(id)
    const picked = await this.assets.pickImage(input.assetId)
    const result = await this.attachAsset(
      character,
      picked.id,
      input.role,
      CharacterImageOrigin.LIBRARY,
    )
    await this.assets.recordUse(picked.id)
    return result
  }

  /** 修改用途，或把一张可用图片移到新位置，其余图片顺延 */
  async updateImage(
    id: string,
    imageId: string,
    input: UpdateCharacterImageRequest,
  ): Promise<Character> {
    await this.findActive(id)
    const image = await this.findImage(id, imageId)
    if (input.role) await this.images.update({ id: imageId, characterId: id }, { role: input.role })
    if (input.sortOrder !== undefined) {
      const ordered = usableImages(await this.images.find({ where: { characterId: id } }))
      if (!ordered.some(row => row.id === imageId))
        throw BusinessException.invalidState('只能调整可用图片的顺序')
      const rest = ordered.filter(row => row.id !== imageId)
      rest.splice(Math.min(input.sortOrder, rest.length), 0, image)
      for (const [index, row] of rest.entries()) {
        if (row.sortOrder !== index)
          await this.images.update({ id: row.id, characterId: id }, { sortOrder: index })
      }
    }
    return this.get(id)
  }

  /** 只删除角色中的记录，素材保留在素材库；仍在生成的设定图不能删除 */
  async removeImage(id: string, imageId: string): Promise<Character> {
    const character = await this.findOrFail(id)
    const image = await this.findImage(id, imageId)
    if (isUnfinished(image) && image.round && (await this.isLive(id, image.round)))
      throw BusinessException.invalidState('设定图正在生成，请等待完成后再删除')
    await this.images.delete({ id: imageId, characterId: id })
    if (image.assetId && character.confirmedSheetAssetId === image.assetId) {
      const stillUsed = await this.images.exists({
        where: { characterId: id, assetId: image.assetId, status: CharacterImageStatus.SUCCEEDED },
      })
      if (!stillUsed)
        await this.characters.update(
          { id, confirmedSheetAssetId: image.assetId },
          { confirmedSheetAssetId: null },
        )
    }
    this.logger.log({ msg: '已删除角色图片', characterId: id, imageId })
    return this.get(id)
  }

  /** 提交生成设定图：先提交版本号与待生成记录，再投递队列 */
  async generateSheet(id: string, input: GenerateCharacterSheetRequest): Promise<Character> {
    const character = await this.findActive(id)
    const rows = await this.images.find({ where: { characterId: id } })
    const latest = latestGenerated(rows)
    if (latest?.round && isUnfinished(latest) && (await this.isLive(id, latest.round)))
      throw BusinessException.invalidState('设定图正在生成中，请稍后再试')
    if (
      rows.filter(row => row.status === CharacterImageStatus.SUCCEEDED).length >=
      CHARACTER_MAX_IMAGES
    )
      throw this.tooMany()

    const round = character.sheetRound + 1
    const bumped = await this.characters.update(
      { id, sheetRound: character.sheetRound },
      { sheetRound: round },
    )
    if (!bumped.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    // 旧轮次的任务已不会再登记结果；失败记录只保留最近一次，避免角色图片中堆积
    await this.images.update(
      { characterId: id, status: UNFINISHED },
      { status: CharacterImageStatus.FAILED, error: '已被新的设定图生成取代' },
    )
    await this.images.delete({ characterId: id, status: CharacterImageStatus.FAILED })
    await this.images.insert({
      id: randomUUID(),
      characterId: id,
      assetId: null,
      role: CharacterImageRole.SHEET,
      origin: CharacterImageOrigin.GENERATED,
      status: CharacterImageStatus.PENDING,
      sortOrder: nextSortOrder(rows),
      round,
      note: input.note || null,
      engine: null,
      error: null,
    })
    const jobId = characterSheetJobId(id, round)
    try {
      await this.queue.add(
        JobName.CHARACTER_SHEET_GENERATE,
        workspaceJob({ characterId: id, round }),
        { ...DEFAULT_JOB_OPTIONS, attempts: CHARACTER_SHEET_ATTEMPTS, jobId },
      )
    } catch (error) {
      await this.images.update(
        { characterId: id, round, status: CharacterImageStatus.PENDING },
        { status: CharacterImageStatus.FAILED, error: errorMessageOf(error, '下发任务失败：') },
      )
      throw error
    }
    this.logger.log({ msg: '已提交角色设定图生成', characterId: id, round, jobId })
    return this.get(id)
  }

  /** 确认一张可用图片为设定图（写脚本时优先绑定），imageId 为 null 时取消确认 */
  async confirmSheet(id: string, input: ConfirmCharacterSheetRequest): Promise<Character> {
    await this.findActive(id)
    let assetId: string | null = null
    if (input.imageId) {
      const image = await this.findImage(id, input.imageId)
      if (image.status !== CharacterImageStatus.SUCCEEDED || !image.assetId)
        throw BusinessException.invalidState('只能确认已生成成功或已添加的图片')
      assetId = image.assetId
    }
    await this.characters.update({ id }, { confirmedSheetAssetId: assetId })
    this.logger.log({ msg: '已确认角色设定图', characterId: id, assetId })
    return this.get(id)
  }

  private async attachAsset(
    character: CharacterEntity,
    assetId: string,
    role: CharacterImageRole,
    origin: CharacterImageOrigin,
  ): Promise<Character> {
    const id = character.id
    const rows = await this.images.find({ where: { characterId: id } })
    if (rows.some(row => row.assetId === assetId && row.status === CharacterImageStatus.SUCCEEDED))
      return this.get(id)
    if (
      rows.filter(row => row.status !== CharacterImageStatus.FAILED).length >= CHARACTER_MAX_IMAGES
    )
      throw this.tooMany()
    const imageId = randomUUID()
    await this.images.insert({
      id: imageId,
      characterId: id,
      assetId,
      role,
      origin,
      status: CharacterImageStatus.SUCCEEDED,
      sortOrder: nextSortOrder(rows),
      round: null,
      note: null,
      engine: null,
      error: null,
    })
    this.logger.log({ msg: '已添加角色图片', characterId: id, imageId, assetId, origin })
    return this.get(id)
  }

  private async toDto(row: CharacterEntity, images: CharacterImageEntity[]): Promise<Character> {
    const latest = latestGenerated(images)
    const running = Boolean(
      latest?.round && isUnfinished(latest) && (await this.isLive(row.id, latest.round)),
    )
    return toCharacter(row, images, running)
  }

  private async isLive(characterId: string, round: number): Promise<boolean> {
    return LIVE_JOB_STATES.has(
      await this.queue.getJobState(characterSheetJobId(characterId, round)),
    )
  }

  private async assertCapacity(characterId: string): Promise<void> {
    const rows = await this.images.find({ where: { characterId } })
    if (
      rows.filter(row => row.status !== CharacterImageStatus.FAILED).length >= CHARACTER_MAX_IMAGES
    )
      throw this.tooMany()
  }

  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    const existing = await this.characters.findOne({
      where: { name, status: CharacterStatus.ACTIVE },
    })
    if (existing && existing.id !== exceptId) throw this.nameTaken(name)
  }

  private async findActive(id: string): Promise<CharacterEntity> {
    const row = await this.findOrFail(id)
    if (row.status !== CharacterStatus.ACTIVE)
      throw BusinessException.invalidState('角色已归档，请先恢复')
    return row
  }

  private async findOrFail(id: string): Promise<CharacterEntity> {
    const row = await this.characters.findOne({ where: { id } })
    if (!row) throw BusinessException.notFound('角色', id)
    return row
  }

  private async findImage(characterId: string, imageId: string): Promise<CharacterImageEntity> {
    const row = await this.images.findOne({ where: { id: imageId, characterId } })
    if (!row) throw BusinessException.notFound('角色图片', imageId)
    return row
  }

  private nameTaken(name: string): BusinessException {
    return BusinessException.invalidState(`已有名为“${name}”的角色，请换一个名称`)
  }

  private tooMany(): BusinessException {
    return BusinessException.invalidState(
      `每个角色最多 ${CHARACTER_MAX_IMAGES} 张图片，请先删除不需要的图片`,
    )
  }
}
