/**
 * @file 知识库接口与 Query hooks
 * @description 条目、图谱与版本请求共享知识库失效前缀，语义检索由用户触发。
 */
import {
  KnowledgeEntrySchema,
  KnowledgeGraphSchema,
  type KnowledgeGraphQuery,
  type KnowledgeListQuery,
  KnowledgeSearchHitSchema,
  type KnowledgeSearchRequest,
  KnowledgeVersionSchema,
  pageResultSchema,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { request } from '@/lib/request'

const EntryPageSchema = pageResultSchema(KnowledgeEntrySchema)
const VersionListSchema = z.array(KnowledgeVersionSchema)
const SearchHitListSchema = z.array(KnowledgeSearchHitSchema)

export function useKnowledgeEntries(query: Partial<KnowledgeListQuery>) {
  return useQuery({
    queryKey: ['knowledge-entries', query],
    queryFn: ({ signal }) =>
      request('/knowledge-entries', { query, schema: EntryPageSchema, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useKnowledgeGraph(query: KnowledgeGraphQuery) {
  return useQuery({
    queryKey: ['knowledge-entries', 'graph', query],
    queryFn: ({ signal }) =>
      request('/knowledge-graph', { query, signal, schema: KnowledgeGraphSchema }),
  })
}

export function useKnowledgeVersions(entryId: string | undefined) {
  return useQuery({
    queryKey: ['knowledge-entries', entryId, 'versions'],
    queryFn: ({ signal }) =>
      request(`/knowledge-entries/${entryId}/versions`, { schema: VersionListSchema, signal }),
    enabled: Boolean(entryId),
  })
}

/** 检索是用户主动触发的一次性操作，用 mutation 而不是 query */
export function useKnowledgeSearch() {
  return useMutation({
    mutationFn: (input: KnowledgeSearchRequest) =>
      request('/knowledge/search', { method: 'POST', body: input, schema: SearchHitListSchema }),
  })
}
