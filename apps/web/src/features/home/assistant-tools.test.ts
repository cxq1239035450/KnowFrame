/**
 * @file 首页对话工具轨迹纯函数测试
 * @description 验证工具调用分组、状态标签（含执行中）、待确认单可操作判断、执行中轮询判断、会话末条待确认判断、能否用文字回复确认（恰好一张且不是发布成片）、等待脚本跟进判断、回答来源名称与参数展示格式。
 */
import {
  AppSection,
  type AssistantMessage,
  AssistantMessageRole,
  AssistantMessageStatus,
  AssistantSystemEngine,
  type AssistantToolCall,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantToolTier,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  canConfirmTicket,
  describeToolArgs,
  engineLabel,
  formatToolArgValue,
  groupToolCalls,
  hasExecutingTicket,
  hasPendingTickets,
  isAwaitingScriptFollowUp,
  isTextConfirmable,
  SCRIPT_FOLLOW_UP_WAIT_MS,
  toolStatusMeta,
} from './assistant-tools'

function call(overrides: Partial<AssistantToolCall>): AssistantToolCall {
  return {
    id: 'm-step-1-1',
    toolName: AssistantToolName.LIST_KNOWLEDGE_CANDIDATES,
    tier: AssistantToolTier.READ,
    title: '查询入库候选',
    args: {},
    status: AssistantToolCallStatus.EXECUTED,
    resultSummary: '共 2 条',
    warning: null,
    targetSection: AppSection.KNOWLEDGE_APPROVALS,
    targetRefId: null,
    executedAt: '2026-12-07T00:00:00.000Z',
    ...overrides,
  }
}

const ticket = call({
  id: 'm-step-2-1',
  toolName: AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE,
  tier: AssistantToolTier.L2,
  status: AssistantToolCallStatus.PENDING_CONFIRMATION,
  executedAt: null,
})

function reply(toolCalls: AssistantToolCall[]): AssistantMessage {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    conversationId: '00000000-0000-4000-8000-000000000000',
    role: AssistantMessageRole.ASSISTANT,
    content: '',
    status: AssistantMessageStatus.COMPLETED,
    error: null,
    engine: null,
    actions: [],
    toolCalls,
    running: false,
    interrupted: false,
    createdAt: '2026-12-07T00:00:00.000Z',
    updatedAt: '2026-12-07T00:00:00.000Z',
  }
}

describe('groupToolCalls', () => {
  it('L2 归入待确认单，只读与 L1 归入轨迹', () => {
    const l1 = call({ id: 'm-step-1-2', tier: AssistantToolTier.L1 })
    const groups = groupToolCalls([call({}), l1, ticket])
    expect(groups.trace.map(item => item.id)).toEqual(['m-step-1-1', 'm-step-1-2'])
    expect(groups.tickets).toEqual([ticket])
  })
})

describe('toolStatusMeta', () => {
  it('已认领未写回结果的确认单显示执行中', () => {
    const claimed = { ...ticket, status: AssistantToolCallStatus.CONFIRMED }
    expect(toolStatusMeta(claimed).label).toBe('执行中')
    expect(toolStatusMeta({ ...claimed, executedAt: '2026-12-07T00:01:00.000Z' }).label).toBe(
      '已确认执行',
    )
    expect(toolStatusMeta(ticket).label).toBe('待确认')
  })
})

describe('canConfirmTicket', () => {
  it('待确认与失败的 L2 单可操作，已确认、已取消和非 L2 不可操作', () => {
    expect(canConfirmTicket(ticket)).toBe(true)
    expect(canConfirmTicket({ ...ticket, status: AssistantToolCallStatus.FAILED })).toBe(true)
    expect(canConfirmTicket({ ...ticket, status: AssistantToolCallStatus.CONFIRMED })).toBe(false)
    expect(canConfirmTicket({ ...ticket, status: AssistantToolCallStatus.CANCELLED })).toBe(false)
    expect(canConfirmTicket(call({ status: AssistantToolCallStatus.FAILED }))).toBe(false)
  })
})

describe('hasPendingTickets', () => {
  it('只看会话最后一条回答', () => {
    expect(hasPendingTickets([reply([ticket])])).toBe(true)
    expect(hasPendingTickets([reply([ticket]), reply([])])).toBe(false)
    expect(
      hasPendingTickets([reply([{ ...ticket, status: AssistantToolCallStatus.FAILED }])]),
    ).toBe(false)
    expect(hasPendingTickets(undefined)).toBe(false)
  })
})

describe('isTextConfirmable', () => {
  it('只有恰好一张且不是发布成片的待确认单才能用文字确认', () => {
    expect(isTextConfirmable(reply([call({}), ticket]))).toBe(true)
    expect(isTextConfirmable(reply([ticket, { ...ticket, id: 'm-step-2-2' }]))).toBe(false)
    expect(
      isTextConfirmable(reply([{ ...ticket, toolName: AssistantToolName.PUBLISH_VIDEO_RENDER }])),
    ).toBe(false)
    expect(
      isTextConfirmable(
        reply([ticket, { ...ticket, id: 'm-step-2-2', status: AssistantToolCallStatus.CANCELLED }]),
      ),
    ).toBe(true)
    expect(isTextConfirmable(undefined)).toBe(false)
  })
})

describe('hasExecutingTicket', () => {
  it('已确认但未写回结果的单需要继续轮询', () => {
    const claimed = { ...ticket, status: AssistantToolCallStatus.CONFIRMED }
    expect(hasExecutingTicket([reply([claimed]), reply([])])).toBe(true)
    expect(
      hasExecutingTicket([reply([{ ...claimed, executedAt: '2026-12-07T00:01:00.000Z' }])]),
    ).toBe(false)
    expect(hasExecutingTicket([reply([ticket])])).toBe(false)
  })
})

describe('describeToolArgs', () => {
  it('使用中文参数名，跳过空值，格式化决定、数组与布尔', () => {
    expect(
      describeToolArgs({
        id: 'c-1',
        decision: 'approve',
        placements: ['youtube-shorts', 'tiktok'],
        enabled: false,
        hashtags: [],
        note: undefined,
      }),
    ).toEqual([
      { key: 'id', label: '对象 id', value: 'c-1' },
      { key: 'decision', label: '审批决定', value: '通过并入库' },
      { key: 'placements', label: '投放位置', value: 'youtube-shorts、tiktok' },
      { key: 'enabled', label: '启用', value: '否' },
    ])
  })

  it('过长的值截断，未知参数名保留原名', () => {
    const [row] = describeToolArgs({ customField: 'a'.repeat(200) })
    expect(row?.label).toBe('customField')
    expect(row?.value).toHaveLength(121)
    expect(formatToolArgValue('x', null)).toBe('—')
    expect(formatToolArgValue('x', { a: 1 })).toBe('{"a":1}')
  })
})

describe('isAwaitingScriptFollowUp', () => {
  const now = Date.parse('2026-12-07T00:10:00.000Z')
  const created = call({
    toolName: AssistantToolName.CREATE_VIDEO_SCRIPT,
    tier: AssistantToolTier.L1,
    executedAt: '2026-12-07T00:00:00.000Z',
  })

  it('最后一条回答刚创建或改写了脚本时等待跟进', () => {
    expect(isAwaitingScriptFollowUp([reply([call({}), created])], now)).toBe(true)
    expect(
      isAwaitingScriptFollowUp(
        [reply([{ ...created, toolName: AssistantToolName.REVISE_VIDEO_SCRIPT }])],
        now,
      ),
    ).toBe(true)
  })

  it('跟进已出现、调用失败、超过等待时间或回答未完成时不再等待', () => {
    expect(isAwaitingScriptFollowUp([reply([created]), reply([ticket])], now)).toBe(false)
    expect(
      isAwaitingScriptFollowUp(
        [reply([{ ...created, status: AssistantToolCallStatus.FAILED }])],
        now,
      ),
    ).toBe(false)
    expect(isAwaitingScriptFollowUp([reply([created])], now + SCRIPT_FOLLOW_UP_WAIT_MS)).toBe(false)
    expect(
      isAwaitingScriptFollowUp(
        [{ ...reply([created]), status: AssistantMessageStatus.RUNNING }],
        now,
      ),
    ).toBe(false)
    expect(isAwaitingScriptFollowUp(undefined, now)).toBe(false)
  })
})

describe('engineLabel', () => {
  it('系统写入的回答显示中文来源，模型引擎原样显示', () => {
    expect(engineLabel(AssistantSystemEngine.SCRIPT_FOLLOW_UP)).toBe('脚本跟进')
    expect(engineLabel(AssistantSystemEngine.TOOL_CONFIRM)).toBe('确认指令')
    expect(engineLabel('agy')).toBe('agy')
    expect(engineLabel(null)).toBeNull()
  })
})
