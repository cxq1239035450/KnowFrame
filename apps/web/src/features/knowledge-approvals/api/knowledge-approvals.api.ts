/**
 * @file 入库审批接口与 Query hooks
 * @description 封装入库候选列表、详情、各状态数量、人工审批（单条与批量）与重新评估请求；批量审批没有专门接口，逐条顺序调用单条审批接口并回报进度，单条失败不中断其余候选。有候选在评估中时轮询列表与详情，数量每 30 秒刷新一次，审批或评估结束后刷新列表与数量。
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
import { getErrorMessage, request } from '@/lib/request'
import type { BatchResult } from '../candidate-review'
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

export interface BatchDecisionInput {
  ids: readonly string[]
  body: DecideKnowledgeCandidateRequest
  onProgress?: (done: number, total: number) => void
}

/** 顺序执行而不是并发：通过会写入知识条目并生成向量，避免一次压上几十个写请求 */
export function useBatchDecideKnowledgeCandidates() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, body, onProgress }: BatchDecisionInput): Promise<BatchResult> => {
      const result: BatchResult = { succeeded: [], failed: [] }
      for (const [index, id] of ids.entries()) {
        try {
          const candidate = await request(`/knowledge-candidates/${id}/decision`, {
            method: 'POST',
            body,
            schema: KnowledgeCandidateSchema,
          })
          queryClient.setQueryData(candidateKeys.detail(candidate.id), candidate)
          result.succeeded.push(id)
        } catch (error) {
          result.failed.push({ id, error: getErrorMessage(error) })
        }
        onProgress?.(index + 1, ids.length)
      }
      return result
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: candidateKeys.lists })
      void queryClient.invalidateQueries({ queryKey: candidateKeys.stats })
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
