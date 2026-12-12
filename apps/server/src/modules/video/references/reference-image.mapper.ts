/**
 * @file 视频参考图映射
 * @description 把参考图实体显式映射为共享包中的对外结构并拼出图片地址；首帧图取最新上传的一张，参考图按上传时间正序。
 */
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import {
  type VideoReferenceImage,
  type VideoReferenceImageSet,
  VideoReferenceRole,
} from '@knowframe/shared'
import { API_PREFIX } from '@configs/app.constants'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'

export function referenceImageUrl(generationId: string, imageId: string): string {
  return workspaceMediaUrl(
    `/${API_PREFIX}/video-generations/${generationId}/reference-images/${imageId}/image`,
  )
}

export function toReferenceImage(entity: VideoReferenceImageEntity): VideoReferenceImage {
  return {
    id: entity.id,
    generationId: entity.generationId,
    role: entity.role,
    imageUrl: referenceImageUrl(entity.generationId, entity.id),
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
