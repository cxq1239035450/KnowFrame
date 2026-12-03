/**
 * @file 情报映射
 * @description 把情报实体显式映射为共享包中的对外结构。
 */
import type { IntelItem } from '@knowframe/shared'
import type { IntelItemEntity } from './entities/intel-item.entity'

export function toIntelItemView(entity: IntelItemEntity): IntelItem {
  return {
    id: entity.id,
    taskId: entity.taskId,
    title: entity.title,
    content: entity.content,
    contentHash: entity.contentHash,
    provenance: {
      sourceType: entity.sourceType,
      sourceUrl: entity.sourceUrl,
      sourceName: entity.sourceName,
      fetchedAt: entity.fetchedAt.toISOString(),
      publishedAt: entity.publishedAt?.toISOString() ?? null,
    },
    createdAt: entity.createdAt.toISOString(),
  }
}
