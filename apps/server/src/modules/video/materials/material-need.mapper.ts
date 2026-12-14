/**
 * @file 素材拓展需求映射
 * @description 把素材需求与素材图版本实体显式映射为共享包中的对外结构；只有参考图仍存在时才给出图片地址（带内容版本参数，采用其他版本后地址变化），参考图被删除后保留 imageId 供追溯。版本按版本号升序，只有已完成的版本给出图片地址，adopted 由需求记录的采用版本号决定。
 */
import {
  type VideoMaterialNeed,
  type VideoMaterialNeedSet,
  VideoMaterialNeedStatus,
  type VideoMaterialVersion,
} from '@knowframe/shared'
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import { API_PREFIX } from '@configs/app.constants'
import type { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import type { VideoMaterialVersionEntity } from '../entities/video-material-version.entity'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { referenceImageRevision, referenceImageUrl } from '../references/reference-image.mapper'

export type MaterialReferenceIndex = ReadonlyMap<
  string,
  Pick<VideoReferenceImageEntity, 'origin' | 'sha256'>
>

export function materialVersionImageUrl(
  generationId: string,
  needId: string,
  versionId: string,
): string {
  return workspaceMediaUrl(
    `/${API_PREFIX}/video-generations/${generationId}/material-needs/${needId}/versions/${versionId}/image`,
  )
}

export function toMaterialVersion(
  entity: VideoMaterialVersionEntity,
  adoptedVersion: number | null,
): VideoMaterialVersion {
  return {
    id: entity.id,
    needId: entity.needId,
    version: entity.version,
    instruction: entity.instruction,
    status: entity.status,
    imageUrl:
      entity.status === VideoMaterialNeedStatus.COMPLETED && entity.storageKey
        ? materialVersionImageUrl(entity.generationId, entity.needId, entity.id)
        : null,
    error: entity.error,
    adopted: entity.version === adoptedVersion,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

export function toMaterialNeed(
  entity: VideoMaterialNeedEntity,
  images: MaterialReferenceIndex,
  versions: readonly VideoMaterialVersionEntity[] = [],
): VideoMaterialNeed {
  const image = entity.imageId ? images.get(entity.imageId) : undefined
  return {
    id: entity.id,
    generationId: entity.generationId,
    shotIndexes: entity.shotIndexes,
    purpose: entity.purpose,
    prompt: entity.prompt,
    name: entity.name,
    origin: entity.origin,
    status: entity.status,
    imageId: entity.imageId,
    imageUrl:
      entity.imageId && image
        ? referenceImageUrl(entity.generationId, entity.imageId, referenceImageRevision(image))
        : null,
    error: entity.error,
    note: entity.note,
    attempt: entity.attempt,
    versions: versions
      .filter(version => version.needId === entity.id)
      .sort((a, b) => a.version - b.version)
      .map(version => toMaterialVersion(version, entity.adoptedVersion ?? null)),
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

export function toMaterialNeedSet(
  generationId: string,
  rows: readonly VideoMaterialNeedEntity[],
  images: MaterialReferenceIndex,
  versions: readonly VideoMaterialVersionEntity[],
  proposing: boolean,
  proposalError: string | null,
): VideoMaterialNeedSet {
  return {
    generationId,
    items: rows.map(row => toMaterialNeed(row, images, versions)),
    proposing,
    proposalError,
  }
}
