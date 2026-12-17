/**
 * @file Agent 调用记录查询隔离测试
 * @description 模拟企业 A 的结果晚于 B 到达，验证相同筛选条件不会跨工作空间复用缓存；执行中的调用只在轮询时限内轮询。
 */
import { AgentCallStatus, type AgentCallPage } from '@knowframe/shared'
import { QueryClient } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import {
  AGENT_CALL_POLL_WINDOW_MS,
  agentCallListOptions,
  isPollingAgentCall,
} from './agent-calls.api'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/lib/request', () => ({ request }))

it('切换企业后 A 的迟到响应不会改写 B 的记录', async () => {
  const client = new QueryClient()
  const query = { page: 1, pageSize: 20 }
  const a = agentCallListOptions('A', query)
  const b = agentCallListOptions('B', query)
  let finish!: (result: AgentCallPage) => void
  const late = new Promise<AgentCallPage>(resolve => {
    finish = resolve
  })
  request.mockReturnValueOnce(late).mockResolvedValueOnce({ ...query, items: [], total: 0 })
  const oldRequest = client.fetchQuery(a)
  await client.fetchQuery(b)
  finish({ ...query, items: [], total: 9 })
  await oldRequest
  expect(client.getQueryData<AgentCallPage>(a.queryKey)?.total).toBe(9)
  expect(client.getQueryData<AgentCallPage>(b.queryKey)?.total).toBe(0)
  client.clear()
})

it('执行中的调用只在轮询时限内轮询，已结束或超时遗留的记录不轮询', () => {
  const now = Date.parse('2026-01-01T01:00:00.000Z')
  const at = (ms: number) => new Date(now - ms).toISOString()
  expect(isPollingAgentCall({ status: AgentCallStatus.RUNNING, updatedAt: at(60_000) }, now)).toBe(
    true,
  )
  expect(
    isPollingAgentCall(
      { status: AgentCallStatus.RUNNING, updatedAt: at(AGENT_CALL_POLL_WINDOW_MS) },
      now,
    ),
  ).toBe(false)
  expect(
    isPollingAgentCall({ status: AgentCallStatus.SUCCEEDED, updatedAt: at(60_000) }, now),
  ).toBe(false)
})
