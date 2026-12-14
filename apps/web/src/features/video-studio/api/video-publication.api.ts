/**
 * @file 视频发布接口与 Query hooks
 * @description 封装成片发布（提交、重新发布）、发布记录列表、当页多成片批量发布状态查询、汇总、单条数据趋势与数据同步请求；有记录正在发布时自动轮询，发布结束或同步数据后刷新列表、汇总与趋势。打开“发布与数据”页时自动同步超过 10 分钟未更新的数据。
 */
import {
  type CreateVideoPublicationsRequest,
  type CreateVideoPublicationsResult,
  CreateVideoPublicationsResultSchema,
  type PageResult,
  pageResultSchema,
  type SyncVideoPublicationMetricsRequest,
  type SyncVideoPublicationMetricsResult,
  SyncVideoPublicationMetricsResultSchema,
  type VideoPublication,
  type VideoPublicationListQuery,
  VideoPublicationSchema,
  type VideoPublicationStats,
  type VideoPublicationStatsQuery,
  VideoPublicationStatsSchema,
  type VideoPublicationTrend,
  VideoPublicationTrendSchema,
} from '@knowframe/shared'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { type QueryParams, request } from '@/lib/request'
import { shouldPollPublications } from '../video-publication'

const POLL_INTERVAL_MS = 3_000

const PublicationPageSchema = pageResultSchema(VideoPublicationSchema)

export type PublicationFilters = VideoPublicationStatsQuery

export const videoPublicationKeys = {
  all: ['video-publications'] as const,
  lists: ['video-publications', 'list'] as const,
  list: (query: VideoPublicationListQuery) => [...videoPublicationKeys.lists, query] as const,
  batch: (renderIds: readonly string[]) =>
    [...videoPublicationKeys.lists, 'batch', ...renderIds] as const,
  stats: (filters: PublicationFilters) => [...videoPublicationKeys.all, 'stats', filters] as const,
  trend: (id: string) => [...videoPublicationKeys.all, 'trend', id] as const,
}

function toQueryParams(query: VideoPublicationListQuery): QueryParams {
  const { renderIds, ...rest } = query
  return {
    ...rest,
    ...(renderIds?.length ? { renderIds: renderIds.join(',') } : {}),
  }
}

/** 发布记录从“发布中”变为结束时刷新全部发布相关缓存（汇总、其他列表、趋势起点） */
function useRefreshWhenSettled(running: boolean): void {
  const queryClient = useQueryClient()
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !running) {
      void queryClient.invalidateQueries({ queryKey: videoPublicationKeys.all })
    }
    wasRunning.current = running
  }, [running, queryClient])
}

export function useVideoPublications(
  query: VideoPublicationListQuery,
): UseQueryResult<PageResult<VideoPublication>> {
  const result = useQuery({
    queryKey: videoPublicationKeys.list(query),
    queryFn: ({ signal }) =>
      request('/video-publications', {
        query: toQueryParams(query),
        schema: PublicationPageSchema,
        signal,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      shouldPollPublications(state.data?.items) ? POLL_INTERVAL_MS : false,
  })
  useRefreshWhenSettled(shouldPollPublications(result.data?.items))
  return result
}

/** 发布对话框中该成片已有的发布记录（投放位置最多 8 个，一页读完） */
export function useRenderPublications(
  renderId: string | undefined,
): UseQueryResult<PageResult<VideoPublication>> {
  const query: VideoPublicationListQuery = { page: 1, pageSize: 20, renderId, sort: 'recent' }
  const result = useQuery({
    queryKey: videoPublicationKeys.list(query),
    queryFn: ({ signal }) =>
      request('/video-publications', {
        query: toQueryParams(query),
        schema: PublicationPageSchema,
        signal,
      }),
    enabled: Boolean(renderId),
    refetchInterval: ({ state }) =>
      shouldPollPublications(state.data?.items) ? POLL_INTERVAL_MS : false,
  })
  useRefreshWhenSettled(shouldPollPublications(result.data?.items))
  return result
}

/** 成片列表整页一次查询全部成片的发布记录，消除逐行 N+1 轮询请求 */
export function useBatchRenderPublications(
  renderIds: readonly string[],
): UseQueryResult<PageResult<VideoPublication>> {
  const uniqueIds = [...new Set(renderIds.filter(Boolean))]
  const result = useQuery({
    queryKey: videoPublicationKeys.batch(uniqueIds),
    queryFn: ({ signal }) =>
      request('/video-publications', {
        query: { page: 1, pageSize: 200, renderIds: uniqueIds.join(','), sort: 'recent' },
        schema: PublicationPageSchema,
        signal,
      }),
    enabled: uniqueIds.length > 0,
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      shouldPollPublications(state.data?.items) ? POLL_INTERVAL_MS : false,
  })
  useRefreshWhenSettled(shouldPollPublications(result.data?.items))
  return result
}

export function useVideoPublicationStats(
  filters: PublicationFilters,
): UseQueryResult<VideoPublicationStats> {
  return useQuery({
    queryKey: videoPublicationKeys.stats(filters),
    queryFn: ({ signal }) =>
      request('/video-publications/stats', {
        query: { ...filters },
        schema: VideoPublicationStatsSchema,
        signal,
      }),
    placeholderData: keepPreviousData,
  })
}

export function useVideoPublicationTrend(id: string): UseQueryResult<VideoPublicationTrend> {
  return useQuery({
    queryKey: videoPublicationKeys.trend(id),
    queryFn: ({ signal }) =>
      request(`/video-publications/${id}/trend`, { schema: VideoPublicationTrendSchema, signal }),
  })
}

export function useCreateVideoPublications(): UseMutationResult<
  CreateVideoPublicationsResult,
  Error,
  CreateVideoPublicationsRequest
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateVideoPublicationsRequest) =>
      request('/video-publications', {
        method: 'POST',
        body,
        schema: CreateVideoPublicationsResultSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: videoPublicationKeys.all }),
  })
}

export function useRetryVideoPublication(): UseMutationResult<VideoPublication, Error, string> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      request(`/video-publications/${id}/retries`, {
        method: 'POST',
        schema: VideoPublicationSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: videoPublicationKeys.all }),
  })
}

export function useSyncVideoPublicationMetrics(): UseMutationResult<
  SyncVideoPublicationMetricsResult,
  Error,
  SyncVideoPublicationMetricsRequest
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: SyncVideoPublicationMetricsRequest) =>
      request('/video-publications/metrics-syncs', {
        method: 'POST',
        body,
        schema: SyncVideoPublicationMetricsResultSchema,
      }),
    onSuccess: result => {
      if (result.synced > 0) {
        void queryClient.invalidateQueries({ queryKey: videoPublicationKeys.all })
      }
    },
  })
}

/** 页面变为可见时同步一次过期数据；同步失败不打扰用户，列表仍显示上次的数据 */
export function useAutoSyncStaleMetrics(active: boolean): { syncing: boolean } {
  const sync = useSyncVideoPublicationMetrics()
  const { mutate } = sync
  // StrictMode 下 effect 会重复执行，ref 保证每次变为可见只同步一次
  const synced = useRef(false)
  useEffect(() => {
    if (!active) {
      synced.current = false
      return
    }
    if (synced.current) return
    synced.current = true
    mutate({ staleOnly: true })
  }, [active, mutate])
  return { syncing: sync.isPending }
}
