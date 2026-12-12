/**
 * @file 后台任务动态接口与 Query hook
 * @description 请求运行中与最近结束的后台任务；有任务在运行时每 5 秒轮询，否则每 20 秒轮询一次。
 */
import { TaskActivityFeedSchema } from '@knowframe/shared'
import { useQuery } from '@tanstack/react-query'
import { request } from '@/lib/request'

const RUNNING_POLL_MS = 5_000
const IDLE_POLL_MS = 20_000

export const taskActivityKeys = {
  feed: ['task-activities'] as const,
}

export function useTaskActivities() {
  return useQuery({
    queryKey: taskActivityKeys.feed,
    queryFn: ({ signal }) =>
      request('/task-activities', { schema: TaskActivityFeedSchema, signal }),
    refetchInterval: ({ state }) =>
      state.data && state.data.running.length > 0 ? RUNNING_POLL_MS : IDLE_POLL_MS,
  })
}
