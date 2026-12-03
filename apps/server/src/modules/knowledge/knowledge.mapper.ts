/**
 * @file 知识库映射
 * @description 把实体显式映射为共享包中的对外结构，避免把实体直接返回给前端。
 */
import type { KnowledgeEntry, KnowledgeVersion } from '@knowframe/shared'
import type { KnowledgeEntryEntity } from './entities/knowledge-entry.entity'
import type { KnowledgeVersionEntity } from './entities/knowledge-version.entity'

export function toKnowledgeEntryView(entity: KnowledgeEntryEntity): KnowledgeEntry {
  return {
    id: entity.id,
    kind: entity.kind,
    title: entity.title,
    category: entity.category,
    currentVersion: entity.currentVersion,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

export function toKnowledgeVersionView(entity: KnowledgeVersionEntity): KnowledgeVersion {
  return {
    entryId: entity.entryId,
    version: entity.version,
    content: entity.content,
    sourceUrl: entity.sourceUrl,
    metadata: entity.metadata,
    createdAt: entity.createdAt.toISOString(),
  }
}
