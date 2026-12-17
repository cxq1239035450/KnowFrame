/**
 * @file 审核经验整理接口与 Query hooks
 * @description 读取本企业审核经验整理概况（新增问题数、自动阈值、最近一次整理），整理排队或进行中时轮询；手动整理成功后刷新概况。整理结果提交入库审批，审批通过后才用于写脚本。
 */
import {
  type VideoReviewLessonOverview,
  VideoReviewLessonOverviewSchema,
  type VideoReviewLessonRun,
  VideoReviewLessonRunSchema,
} from '@knowframe/shared'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { request } from '@/lib/request'
import { isReviewLessonRunActive } from '../review-lessons'

const POLL_INTERVAL_MS = 3_000

export const reviewLessonKeys = {
  overview: ['video-review-lessons', 'overview'] as const,
}

export function useReviewLessonOverview(): UseQueryResult<VideoReviewLessonOverview> {
  return useQuery({
    queryKey: reviewLessonKeys.overview,
    queryFn: ({ signal }) =>
      request('/video-review-lessons/overview', {
        schema: VideoReviewLessonOverviewSchema,
        signal,
      }),
    refetchInterval: query =>
      isReviewLessonRunActive(query.state.data?.latestRun ?? null) ? POLL_INTERVAL_MS : false,
  })
}

export function useStartReviewLessonRun(): UseMutationResult<VideoReviewLessonRun, Error, void> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      request('/video-review-lessons/runs', { method: 'POST', schema: VideoReviewLessonRunSchema }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: reviewLessonKeys.overview }),
  })
}
