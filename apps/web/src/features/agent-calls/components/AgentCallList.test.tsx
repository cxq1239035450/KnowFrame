/**
 * @file Agent 调用记录展示测试
 * @description 用模拟返回检查筛选参数、错误时的缓存处理以及重试成功后仍能追溯的失败尝试、知识版本和零分反馈。
 */
import {
  AgentCallDetailSchema,
  AgentCallStatus,
  AgentFeedbackKind,
  AgentOperation,
  ErrorCode,
} from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/request'
import { AgentCallDetails } from './AgentCallDrawer'
import { AgentCallList } from './AgentCallList'

const { list, detail } = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn() }))
vi.mock('../api/agent-calls.api', () => ({ useAgentCalls: list, useAgentCall: detail }))

const id = '00000000-0000-4000-8000-000000000001'
const subjectId = '00000000-0000-4000-8000-000000000002'
const entryId = '00000000-0000-4000-8000-000000000003'
const startedAt = '2026-11-10T10:00:00.000Z'
const latest = {
  provider: 'mock',
  engine: 'test-engine',
  status: AgentCallStatus.SUCCEEDED,
  startedAt,
  durationMs: 1050,
}
const attempt = {
  ...latest,
  attempt: 2,
  finishedAt: '2026-11-10T10:00:01.050Z',
  policyVersion: 'policy-v2',
  inputHash: 'a'.repeat(64),
  outputHash: 'b'.repeat(64),
  promptHash: null,
  reused: false,
  runHash: null,
  retryable: null,
  errorKind: null,
  references: [{ entryId, version: 3 }],
}
const call = AgentCallDetailSchema.parse({
  ...latest,
  id,
  operation: AgentOperation.DRAFT_VIDEO_SCRIPT,
  parentId: null,
  subjectId,
  updatedAt: attempt.finishedAt,
  attemptCount: 2,
  feedbackCount: 1,
  attempts: [
    {
      ...attempt,
      attempt: 1,
      status: AgentCallStatus.FAILED,
      retryable: true,
      errorKind: 'timeout',
      outputHash: null,
    },
    attempt,
  ],
  feedback: [
    {
      kind: AgentFeedbackKind.REVIEW,
      score: 0,
      metrics: { issues: 0 },
      createdAt: attempt.finishedAt,
    },
  ],
})

beforeEach(() => {
  list.mockReturnValue({ data: { items: [call], total: 1 } })
  detail.mockReturnValue({})
})

function renderList(query = ''): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/agent-calls' + query]}>
      <AgentCallList />
    </MemoryRouter>,
  )
}

it('筛选和打开详情分别使用业务 ID 与调用 ID，不接收地址中的其他企业 ID', () => {
  const html = renderList(
    `?operation=draftVideoScript&status=succeeded&subjectId=${subjectId}&call=${id}&workspaceId=other`,
  )
  expect(list).toHaveBeenLastCalledWith({
    page: 1,
    pageSize: 20,
    operation: AgentOperation.DRAFT_VIDEO_SCRIPT,
    status: AgentCallStatus.SUCCEEDED,
    subjectId,
  })
  expect(detail).toHaveBeenLastCalledWith(id)
  expect(html).toContain('test-engine')
  expect(html).toContain('1.05 秒')
})

it('忽略非法参数，区分无记录和没有匹配的调用', () => {
  list.mockReturnValue({ isPending: true })
  expect(renderList()).toContain('加载调用记录')
  list.mockReturnValue({ data: { items: [], total: 0 } })
  expect(renderList('?subjectId=bad&call=bad&status=unknown&page=-1')).toContain(
    '当前企业暂无调用记录',
  )
  expect(list).toHaveBeenLastCalledWith({
    page: 1,
    pageSize: 20,
    operation: undefined,
    status: undefined,
    subjectId: undefined,
  })
  expect(detail).toHaveBeenLastCalledWith(undefined)
  expect(renderList('?status=running')).toContain('没有符合筛选条件的调用')
})

it('网络错误可重试，权限失效时隐藏缓存的调用数据', () => {
  list.mockReturnValue({ error: new Error('离线') })
  expect(renderList()).toMatch(/重\s*试/)
  list.mockReturnValue({
    error: new ApiError('禁止访问', 403, ErrorCode.HTTP_ERROR),
    data: { items: [call], total: 1 },
  })
  const html = renderList()
  expect(html).toContain('无权查看')
  expect(html).not.toContain('test-engine')
})

it('调用成功仍保留前次失败原因、接入策略及实际引用版本，零分与零计数可见', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <AgentCallDetails call={call} onOpen={vi.fn()} />
    </MemoryRouter>,
  )
  for (const label of [
    '生成视频脚本',
    '成功',
    'timeout',
    '可重试',
    'policy-v2',
    '引用版本 v3',
    '评分 0',
    '问题数 0',
  ]) {
    expect(html).toContain(label)
  }
  expect(html).toContain(`/knowledge?entry=${entryId}`)
})
