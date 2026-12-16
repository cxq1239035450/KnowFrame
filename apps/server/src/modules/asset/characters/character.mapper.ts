/**
 * @file 角色卡映射
 * @description 把角色与角色图片实体显式映射为共享包中的对外结构：可用图片只包含已有素材的成功图片并按排序返回，封面优先使用已确认的设定图；最近一次设定图生成单独给出，是否仍在执行由调用方根据队列状态传入。媒体地址复用素材媒体地址。
 */
import {
  type Character,
  type CharacterImage,
  CharacterImageStatus,
  type CharacterSheetGeneration,
} from '@knowframe/shared'
import { assetMediaUrl } from '../asset.mapper'
import type { CharacterImageEntity } from '../entities/character-image.entity'
import type { CharacterEntity } from '../entities/character.entity'

const UNFINISHED: ReadonlySet<CharacterImageStatus> = new Set([
  CharacterImageStatus.PENDING,
  CharacterImageStatus.RUNNING,
])

export function isUnfinished(image: Pick<CharacterImageEntity, 'status'>): boolean {
  return UNFINISHED.has(image.status)
}

export function compareImages(a: CharacterImageEntity, b: CharacterImageEntity): number {
  return a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime()
}

/** 可以使用的图片：成功且已存入素材库 */
export function usableImages(images: readonly CharacterImageEntity[]): CharacterImageEntity[] {
  return images
    .filter(image => image.status === CharacterImageStatus.SUCCEEDED && image.assetId)
    .sort(compareImages)
}

/** 最近一次 Agent 生成的设定图记录 */
export function latestGenerated(
  images: readonly CharacterImageEntity[],
): CharacterImageEntity | undefined {
  return images
    .filter(image => image.round !== null)
    .reduce<CharacterImageEntity | undefined>(
      (latest, image) => (!latest || (image.round ?? 0) > (latest.round ?? 0) ? image : latest),
      undefined,
    )
}

export function toCharacterImage(entity: CharacterImageEntity): CharacterImage {
  return {
    id: entity.id,
    assetId: entity.assetId,
    role: entity.role,
    origin: entity.origin,
    status: entity.status,
    sortOrder: entity.sortOrder,
    round: entity.round,
    note: entity.note,
    engine: entity.engine,
    error: entity.error,
    mediaUrl: entity.assetId ? assetMediaUrl(entity.assetId) : null,
    createdAt: entity.createdAt.toISOString(),
  }
}

function toSheetGeneration(
  image: CharacterImageEntity | undefined,
  running: boolean,
): CharacterSheetGeneration | null {
  if (!image?.round) return null
  return {
    imageId: image.id,
    round: image.round,
    status: image.status,
    note: image.note,
    error: image.error,
    running: running && isUnfinished(image),
  }
}

export function toCharacter(
  entity: CharacterEntity,
  images: readonly CharacterImageEntity[],
  sheetRunning: boolean,
): Character {
  const usable = usableImages(images)
  const coverAssetId =
    (entity.confirmedSheetAssetId &&
      usable.find(image => image.assetId === entity.confirmedSheetAssetId)?.assetId) ||
    usable[0]?.assetId
  return {
    id: entity.id,
    name: entity.name,
    appearance: entity.appearance,
    wardrobe: entity.wardrobe,
    personality: entity.personality,
    speakingTone: entity.speakingTone,
    voiceId: entity.voiceId,
    status: entity.status,
    confirmedSheetAssetId: entity.confirmedSheetAssetId,
    coverUrl: coverAssetId ? assetMediaUrl(coverAssetId) : null,
    images: usable.map(toCharacterImage),
    sheetGeneration: toSheetGeneration(latestGenerated(images), sheetRunning),
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}
