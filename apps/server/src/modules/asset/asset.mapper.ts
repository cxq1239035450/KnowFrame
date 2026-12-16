/**
 * @file 素材映射
 * @description 把素材实体显式映射为共享包中的对外结构并拼出带工作空间签名的媒体地址；生成关键词与标签筛选使用的检索文本。
 */
import type { Asset } from '@knowframe/shared'
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import { API_PREFIX } from '@configs/app.constants'
import type { AssetEntity } from './entities/asset.entity'

export function assetMediaUrl(id: string): string {
  return workspaceMediaUrl(`/${API_PREFIX}/assets/${id}/media`)
}

/** 标签前后加 # 存放，按标签筛选时只命中完整标签 */
export function assetSearchText(
  name: string,
  description: string,
  tags: readonly string[],
): string {
  return [name, description, tags.map(tag => `#${tag}#`).join('')].join('\n').toLowerCase()
}

/** 转义 LIKE 通配符，用户输入的 % 和 _ 按字面匹配 */
export function likePattern(value: string): string {
  return `%${value.toLowerCase().replace(/[\\%_]/g, char => `\\${char}`)}%`
}

export function toAsset(entity: AssetEntity): Asset {
  return {
    id: entity.id,
    kind: entity.kind,
    name: entity.name,
    description: entity.description,
    tags: entity.tags,
    authenticity: entity.authenticity,
    source: entity.source,
    sourceGenerationId: entity.sourceGenerationId,
    status: entity.status,
    contentType: entity.contentType,
    bytes: entity.bytes,
    width: entity.width,
    height: entity.height,
    durationSec: entity.durationSec,
    licenseNote: entity.licenseNote,
    usageCount: entity.usageCount,
    lastUsedAt: entity.lastUsedAt?.toISOString() ?? null,
    mediaUrl: assetMediaUrl(entity.id),
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}
