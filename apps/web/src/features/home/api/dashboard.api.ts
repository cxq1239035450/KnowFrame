/**
 * @file 首页看板接口与 Query hook
 * @description 按用户时区获取首页看板（各模块核心数字、待处理事项、最近动态与近 7 天趋势），每分钟自动刷新一次。
 */
import { DashboardSchema } from '@knowframe/shared'
import { useQuery } from '@tanstack/react-query'
import { request } from '@/lib/request'
import { getUserTimeZone } from '@/components/assistant/assistant-tools'

const REFRESH_INTERVAL_MS = 60_000

export function useDashboard() {
  const timeZone = getUserTimeZone()
  return useQuery({
    queryKey: ['dashboard', timeZone],
    queryFn: ({ signal }) =>
      request('/dashboard', { query: { timeZone }, schema: DashboardSchema, signal }),
    refetchInterval: REFRESH_INTERVAL_MS,
  })
}
