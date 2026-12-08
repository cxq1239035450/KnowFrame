/**
 * @file 知识库映射
 * @description 把实体显式映射为共享包中的对外结构，避免把实体直接返回给前端。
 */
import type { KnowledgeCandidate, KnowledgeEntry, KnowledgeVersion } from '@knowframe/shared'
import type { KnowledgeCandidateEntity } from './entities/knowledge-candidate.entity'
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

export function toKnowledgeCandidateView(entity: KnowledgeCandidateEntity): KnowledgeCandidate {
  return {
    id: entity.id,
    source: entity.source,
    sourceRef: entity.sourceRef,
    sourceKey: entity.sourceKey,
    kind: entity.kind,
    title: entity.title,
    content: entity.content,
    sourceUrl: entity.sourceUrl,
    category: entity.category,
    status: entity.status,
    assessment: entity.assessment,
    assessError: entity.assessError,
    scorecard: entity.scorecard,
    decision:
      entity.decision && entity.decidedAt
        ? {
            decision: entity.decision,
            decidedBy: entity.decidedBy ?? '',
            note: entity.decisionNote,
            decidedAt: entity.decidedAt.toISOString(),
          }
        : null,
    entryId: entity.entryId,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}
