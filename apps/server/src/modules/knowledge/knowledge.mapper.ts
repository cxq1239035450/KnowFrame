/**
 * @file 知识库映射
 * @description 把实体显式映射为共享包中的对外结构，图谱只保留本次可见条目间的显式引用。
 */
import { z } from 'zod'
import {
  CitationSchema,
  type KnowledgeCandidate,
  type KnowledgeEntry,
  type KnowledgeGraph,
  type KnowledgeVersion,
} from '@knowframe/shared'
import type { KnowledgeCandidateEntity } from './entities/knowledge-candidate.entity'
import type { KnowledgeEntryEntity } from './entities/knowledge-entry.entity'
import type { KnowledgeVersionEntity } from './entities/knowledge-version.entity'

export function toKnowledgeEntryView(entity: KnowledgeEntryEntity): KnowledgeEntry {
  return {
    id: entity.id,
    kind: entity.kind,
    title: entity.title,
    category: entity.category,
    profileId: entity.profileId,
    currentVersion: entity.currentVersion,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

const CitationIdsSchema = z
  .array(CitationSchema.pick({ entryId: true }).nullable().catch(null))
  .catch([])
const GraphSourceSchema = z.httpUrl().nullable().catch(null)

export function toKnowledgeGraphView(
  entries: KnowledgeEntryEntity[],
  versions: Pick<KnowledgeVersionEntity, 'entryId' | 'sourceUrl' | 'metadata'>[],
  total: number,
): KnowledgeGraph {
  const visible = new Set(entries.map(entry => entry.id))
  const current = new Map(versions.map(version => [version.entryId, version]))
  return {
    total,
    entries: entries.map(entry => {
      const version = current.get(entry.id)
      const relatedIds = new Set<string>()
      for (const citation of CitationIdsSchema.parse(version?.metadata?.citations)) {
        if (citation && citation.entryId !== entry.id && visible.has(citation.entryId)) {
          relatedIds.add(citation.entryId)
        }
      }
      return {
        ...toKnowledgeEntryView(entry),
        sourceUrl: GraphSourceSchema.parse(version?.sourceUrl),
        relatedIds: [...relatedIds],
      }
    }),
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
    profileId: entity.profileId,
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
