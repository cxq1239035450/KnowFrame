/**
 * @file 爆款内容拆解接口与 Query hooks
 * @description 按爆款内容 id 查询对应的视频分析任务（列表状态列与详情的拆解区共用，有任务在分析或校验时轮询），以及手动发起拆解（按链接分析，同一条内容已有任务时服务端返回已有任务）与重新分析；拆解的结果仍由视频分析页统一管理。
 */
import {
  type CreateVideoAnalysisLinkRequest,
  pageResultSchema,
  VideoAnalysisSchema,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAnalysisActive } from '@/components/video-analysis/analysis-status'
import { request } from '@/lib/request'
import { toBreakdownQueryIds } from '../social-breakdown'

const POLL_INTERVAL_MS = 3_000

const AnalysisPageSchema = pageResultSchema(VideoAnalysisSchema)

/** 与视频分析页的查询键同属 video-analyses，任一处更新后两边都会刷新 */
const breakdownKeys = {
  all: ['video-analyses'] as const,
  bySocialVideos: (ids: readonly string[]) =>
    [...breakdownKeys.all, 'social-breakdowns', ids] as const,
}

export function useSocialBreakdowns(socialVideoIds: readonly string[]) {
  const ids = toBreakdownQueryIds(socialVideoIds)
  return useQuery({
    queryKey: breakdownKeys.bySocialVideos(ids),
    queryFn: ({ signal }) =>
      request('/video-analyses', {
        query: { socialVideoIds: ids.join(','), page: 1, pageSize: Math.max(ids.length, 1) },
        schema: AnalysisPageSchema,
        signal,
      }),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.items.some(isAnalysisActive) ? POLL_INTERVAL_MS : false,
  })
}

function useBreakdownMutation<T>(path: (input: T) => string, body?: (input: T) => unknown) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: T) =>
      request(path(input), { method: 'POST', body: body?.(input), schema: VideoAnalysisSchema }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: breakdownKeys.all })
    },
  })
}

export function useStartSocialBreakdown() {
  return useBreakdownMutation<CreateVideoAnalysisLinkRequest>(
    () => '/video-analyses/links',
    body => body,
  )
}

export function useRerunSocialBreakdown() {
  return useBreakdownMutation<string>(id => `/video-analyses/${id}/runs`)
}
