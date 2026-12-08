/**
 * @file 入库审批接口与 Query hooks
 * @description 封装入库候选列表、详情、各状态数量、人工审批与重新评估请求；有候选在评估中时轮询列表与详情，数量每 30 秒刷新一次，审批或评估结束后刷新列表与数量。
 */
import {
  type DecideKnowledgeCandidateRequest,
  KnowledgeCandidateSchema,
  type KnowledgeCandidateListQuery,
  KnowledgeCandidateStatsSchema,
  pageResultSchema,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { request } from '@/lib/request'
import { isCandidateAssessing } from '../candidate-status'

const POLL_INTERVAL_MS = 3_000
const STATS_POLL_INTERVAL_MS = 30_000

const CandidatePageSchema = pageResultSchema(KnowledgeCandidateSchema)

const candidateKeys = {
  all: ['knowledge-candidates'] as const,
  lists: ['knowledge-candidates', 'list'] as const,
  list: (query: KnowledgeCandidateListQuery) => [...candidateKeys.lists, query] as const,
  detail: (id: string) => [...candidateKeys.all, 'detail', id] as const,
  stats: ['knowledge-candidates', 'stats'] as const,
}

export function useKnowledgeCandidates(query: KnowledgeCandidateListQuery) {
  return useQuery({
    queryKey: candidateKeys.list(query),
    queryFn: ({ signal }) =>
      request('/knowledge-candidates', {
        query: { ...query },
        schema: CandidatePageSchema,
        signal,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.items.some(isCandidateAssessing) ? POLL_INTERVAL_MS : false,
  })
}

/** 评估结束（assessing → 其他状态）时刷新列表与数量 */
export function useKnowledgeCandidate(id: string | undefined) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: candidateKeys.detail(id ?? ''),
    queryFn: ({ signal }) =>
      request(`/knowledge-candidates/${id}`, { schema: KnowledgeCandidateSchema, signal }),
    enabled: Boolean(id),
    refetchInterval: ({ state }) =>
      state.data && isCandidateAssessing(state.data) ? POLL_INTERVAL_MS : false,
  })
  const assessing = query.data ? isCandidateAssessing(query.data) : undefined
  const wasAssessing = useRef(false)
  useEffect(() => {
    if (wasAssessing.current && assessing === false) {
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists })
      void queryClient.invalidateQueries({ queryKey: candidateKeys.stats })
    }
    wasAssessing.current = assessing === true
  }, [assessing, queryClient])
  return query
}

export function useKnowledgeCandidateStats() {
  return useQuery({
    queryKey: candidateKeys.stats,
    queryFn: ({ signal }) =>
      request('/knowledge-candidates/stats', { schema: KnowledgeCandidateStatsSchema, signal }),
    refetchInterval: STATS_POLL_INTERVAL_MS,
  })
}

/** 菜单角标：待审批数量；接口不可用时不显示 */
export function usePendingApprovalCount(): number {
  return useKnowledgeCandidateStats().data?.pending ?? 0
}

export function useDecideKnowledgeCandidate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: DecideKnowledgeCandidateRequest }) =>
      request(`/knowledge-candidates/${id}/decision`, {
        method: 'POST',
        body,
        schema: KnowledgeCandidateSchema,
      }),
    onSuccess: candidate => {
      queryClient.setQueryData(candidateKeys.detail(candidate.id), candidate)
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists })
      void queryClient.invalidateQueries({ queryKey: candidateKeys.stats })
      // 审批通过会写入新的知识条目
      void queryClient.invalidateQueries({ queryKey: ['knowledge-entries'] })
    },
  })
}

export function useRetryCandidateAssessment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      request(`/knowledge-candidates/${id}/assessments`, {
        method: 'POST',
        schema: KnowledgeCandidateSchema,
      }),
    onSuccess: candidate => {
      queryClient.setQueryData(candidateKeys.detail(candidate.id), candidate)
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists })
      void queryClient.invalidateQueries({ queryKey: candidateKeys.stats })
    },
  })
}
