/**
 * @file 视频分析接口与 Query hooks
 * @description 封装视频分析的列表、详情、上传创建、按链接创建（服务端下载视频后分析）、重新分析与重新 bot 校验；分析或校验进行中时轮询，结束后刷新列表。
 */
import {
  type CreateVideoAnalysisLinkRequest,
  pageResultSchema,
  type VideoAnalysisListQuery,
  VideoAnalysisSchema,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { request } from '@/lib/request'
import { isAnalysisActive } from '@/components/video-analysis/analysis-status'

const POLL_INTERVAL_MS = 3_000

const AnalysisPageSchema = pageResultSchema(VideoAnalysisSchema)

/** 按爆款内容查询在情报中心的拆解 hooks 中，这里只按状态与来源筛选 */
type AnalysisListQuery = Omit<VideoAnalysisListQuery, 'socialVideoIds'>

const analysisKeys = {
  all: ['video-analyses'] as const,
  lists: ['video-analyses', 'list'] as const,
  list: (query: AnalysisListQuery) => [...analysisKeys.lists, query] as const,
  detail: (id: string) => [...analysisKeys.all, 'detail', id] as const,
}

export function useVideoAnalyses(query: AnalysisListQuery) {
  return useQuery({
    queryKey: analysisKeys.list(query),
    queryFn: ({ signal }) =>
      request('/video-analyses', { query: { ...query }, schema: AnalysisPageSchema, signal }),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.items.some(isAnalysisActive) ? POLL_INTERVAL_MS : false,
  })
}

/** 分析与校验都结束时刷新列表，列表中的状态与 bot 结论随之更新 */
export function useVideoAnalysis(id: string | undefined) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: analysisKeys.detail(id ?? ''),
    queryFn: ({ signal }) =>
      request(`/video-analyses/${id}`, { schema: VideoAnalysisSchema, signal }),
    enabled: Boolean(id),
    refetchInterval: ({ state }) =>
      state.data && isAnalysisActive(state.data) ? POLL_INTERVAL_MS : false,
  })
  const active = query.data ? isAnalysisActive(query.data) : undefined
  const wasActive = useRef(false)
  useEffect(() => {
    if (wasActive.current && active === false) {
      void queryClient.invalidateQueries({ queryKey: analysisKeys.lists })
    }
    wasActive.current = active === true
  }, [active, queryClient])
  return query
}

function useAnalysisMutation<T>(path: (input: T) => string, body?: (input: T) => unknown) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: T) =>
      request(path(input), { method: 'POST', body: body?.(input), schema: VideoAnalysisSchema }),
    onSuccess: analysis => {
      queryClient.setQueryData(analysisKeys.detail(analysis.id), analysis)
      void queryClient.invalidateQueries({ queryKey: analysisKeys.lists })
    },
  })
}

export function useCreateVideoAnalysis() {
  return useAnalysisMutation<FormData>(
    () => '/video-analyses',
    form => form,
  )
}

export function useCreateVideoAnalysisLink() {
  return useAnalysisMutation<CreateVideoAnalysisLinkRequest>(
    () => '/video-analyses/links',
    body => body,
  )
}

export function useRerunVideoAnalysis() {
  return useAnalysisMutation<string>(id => `/video-analyses/${id}/runs`)
}

export function useRetryVideoAnalysisReview() {
  return useAnalysisMutation<string>(id => `/video-analyses/${id}/reviews`)
}
