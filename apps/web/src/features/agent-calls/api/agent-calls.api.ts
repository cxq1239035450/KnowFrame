/**
 * @file Agent 调用记录查询
 * @description 列表和详情缓存按企业隔离，取消离开的请求，仅在调用执行期间轮询；超过轮询时限仍显示执行中的调用（进程中断未能回写结束状态）不再触发轮询。企业身份由统一请求客户端提供。
 */
import {
  type AgentCall,
  type AgentCallDetail,
  AgentCallDetailSchema,
  type AgentCallPage,
  AgentCallPageSchema,
  type AgentCallQuery,
  AgentCallStatus,
} from '@knowframe/shared'
import { useQuery, type UseQueryOptions, type UseQueryResult } from '@tanstack/react-query'
import { request } from '@/lib/request'
import { useWorkspace } from '@/lib/workspace-context'

const POLL_MS = 4000
/** 长于单次 Agent 调用的超时；更久仍未结束的记录视为中断遗留 */
export const AGENT_CALL_POLL_WINDOW_MS = 30 * 60 * 1000

export function isPollingAgentCall(
  call: Pick<AgentCall, 'status' | 'updatedAt'>,
  now: number = Date.now(),
): boolean {
  return (
    call.status === AgentCallStatus.RUNNING &&
    now - Date.parse(call.updatedAt) < AGENT_CALL_POLL_WINDOW_MS
  )
}

export function agentCallListOptions(
  workspaceId: string,
  query: AgentCallQuery,
): UseQueryOptions<AgentCallPage> {
  return {
    queryKey: ['agent-calls', workspaceId, 'list', query],
    queryFn: ({ signal }) =>
      request('/agent-calls', { schema: AgentCallPageSchema, query, signal }),
    refetchInterval: ({ state }) =>
      !state.error && state.data?.items.some(call => isPollingAgentCall(call)) ? POLL_MS : false,
  }
}

export function useAgentCalls(query: AgentCallQuery): UseQueryResult<AgentCallPage> {
  return useQuery(agentCallListOptions(useWorkspace().current.id, query))
}

export function useAgentCall(id: string | undefined): UseQueryResult<AgentCallDetail> {
  const { current } = useWorkspace()
  return useQuery({
    queryKey: ['agent-calls', current.id, 'detail', id],
    queryFn: ({ signal }) =>
      request(`/agent-calls/${id}`, { schema: AgentCallDetailSchema, signal }),
    enabled: Boolean(id),
    staleTime: 0,
    refetchInterval: ({ state }) =>
      !state.error && state.data && isPollingAgentCall(state.data) ? POLL_MS : false,
  })
}
