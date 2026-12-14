/**
 * @file 视频参考图映射
 * @description 把参考图实体显式映射为共享包中的对外结构（含来源：上传、素材库或 AI 生成）并拼出图片地址（AI 生成的参考图带内容版本参数，采用其他版本后地址随之变化）；首帧图取最新上传的一张，参考图按上传时间正序。
 */
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import {
  type VideoReferenceImage,
  type VideoReferenceImageSet,
  VideoReferenceOrigin,
  VideoReferenceRole,
} from '@knowframe/shared'
import { API_PREFIX } from '@configs/app.constants'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'

/** revision 随图片内容变化，内容可被替换的图片（采用素材拓展的其他版本）据此让页面重新加载 */
export function referenceImageUrl(
  generationId: string,
  imageId: string,
  revision?: string,
): string {
  const url = workspaceMediaUrl(
    `/${API_PREFIX}/video-generations/${generationId}/reference-images/${imageId}/image`,
  )
  return revision ? `${url}${url.includes('?') ? '&' : '?'}rev=${revision}` : url
}

/** 只有 AI 生成的参考图会被替换内容，其他来源保持原地址 */
export function referenceImageRevision(
  entity: Pick<VideoReferenceImageEntity, 'origin' | 'sha256'>,
): string | undefined {
  return entity.origin === VideoReferenceOrigin.AI_GENERATED && entity.sha256
    ? entity.sha256.slice(0, 12)
    : undefined
}

export function toReferenceImage(entity: VideoReferenceImageEntity): VideoReferenceImage {
  return {
    id: entity.id,
    generationId: entity.generationId,
    role: entity.role,
    name: entity.name ?? null,
    assetId: entity.assetId ?? null,
    origin:
      entity.origin ?? (entity.assetId ? VideoReferenceOrigin.ASSET : VideoReferenceOrigin.UPLOAD),
    imageUrl: referenceImageUrl(entity.generationId, entity.id, referenceImageRevision(entity)),
    createdAt: entity.createdAt.toISOString(),
  }
}

/** rows 已按上传时间正序；并发替换的瞬间可能有多张首帧图，取最后一张 */
export function latestFirstFrame(
  rows: readonly VideoReferenceImageEntity[],
): VideoReferenceImageEntity | undefined {
  return rows.filter(row => row.role === VideoReferenceRole.FIRST_FRAME).at(-1)
}

export function toReferenceImageSet(
  generationId: string,
  rows: readonly VideoReferenceImageEntity[],
): VideoReferenceImageSet {
  const firstFrame = latestFirstFrame(rows)
  return {
    generationId,
    firstFrame: firstFrame ? toReferenceImage(firstFrame) : null,
    references: rows.filter(row => row.role === VideoReferenceRole.REFERENCE).map(toReferenceImage),
  }
}
