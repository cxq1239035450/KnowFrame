/**
 * @file 助手对话展示纯函数测试
 * @description 验证回答进行中与可重新回答的判断、工具调用分组（含修改提案分组与是否待处理）、状态标签（含执行中）、待确认单可操作判断、执行中轮询判断、会话末条待确认判断、能否用文字回复确认（恰好一张且不是发布成片）、等待脚本跟进判断、回答来源名称与参数展示格式。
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
  findRetryableReply,
  formatToolArgValue,
  groupToolCalls,
  hasExecutingTicket,
  hasPendingReply,
  hasPendingTickets,
  isAwaitingScriptFollowUp,
  isOpenProposal,
  isReplyPending,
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

const message = (overrides: Partial<AssistantMessage>): AssistantMessage => ({
  ...reply([]),
  ...overrides,
})

const user = message({ role: AssistantMessageRole.USER })

describe('isReplyPending / hasPendingReply', () => {
  it('回答中且未中断才继续轮询', () => {
    expect(isReplyPending(message({ status: AssistantMessageStatus.RUNNING, running: true }))).toBe(
      true,
    )
    expect(
      isReplyPending(message({ status: AssistantMessageStatus.RUNNING, interrupted: true })),
    ).toBe(false)
    expect(isReplyPending(message({ status: AssistantMessageStatus.FAILED }))).toBe(false)
    expect(hasPendingReply(undefined)).toBe(false)
    expect(hasPendingReply([user, message({ status: AssistantMessageStatus.RUNNING })])).toBe(true)
  })
})

describe('findRetryableReply', () => {
  it('最后一条失败或中断的回答可以重新回答', () => {
    const failed = message({ status: AssistantMessageStatus.FAILED })
    const stuck = message({ status: AssistantMessageStatus.RUNNING, interrupted: true })
    expect(findRetryableReply([user, failed])).toBe(failed)
    expect(findRetryableReply([user, stuck])).toBe(stuck)
  })

  it('已完成、进行中或不是最后一条时不能重新回答', () => {
    expect(findRetryableReply([user, message({})])).toBeUndefined()
    expect(
      findRetryableReply([user, message({ status: AssistantMessageStatus.RUNNING })]),
    ).toBeUndefined()
    expect(
      findRetryableReply([message({ status: AssistantMessageStatus.FAILED }), user]),
    ).toBeUndefined()
    expect(findRetryableReply([])).toBeUndefined()
  })
})

describe('groupToolCalls', () => {
  it('L2 归入待确认单，只读与 L1 归入轨迹', () => {
    const l1 = call({ id: 'm-step-1-2', tier: AssistantToolTier.L1 })
    const groups = groupToolCalls([call({}), l1, ticket])
    expect(groups.trace.map(item => item.id)).toEqual(['m-step-1-1', 'm-step-1-2'])
    expect(groups.tickets).toEqual([ticket])
    expect(groups.proposals).toEqual([])
  })

  it('已登记的提案单独分组，预演失败的提案留在轨迹', () => {
    const proposal = call({
      id: 'm-step-1-3',
      toolName: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
      tier: AssistantToolTier.PROPOSAL,
      status: AssistantToolCallStatus.PROPOSED,
      proposal: {
        baseRevision: 2,
        rationale: '改字幕',
        ops: [
          { op: 'shot.update', id: 'o1', shot: 1, caption: 'Hi', before: { caption: 'Hello' } },
        ],
      },
    })
    const failed = call({
      id: 'm-step-1-4',
      toolName: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
      tier: AssistantToolTier.PROPOSAL,
      status: AssistantToolCallStatus.FAILED,
    })
    const groups = groupToolCalls([proposal, failed])
    expect(groups.proposals).toEqual([proposal])
    expect(groups.trace).toEqual([failed])
    expect(isOpenProposal(proposal)).toBe(true)
    expect(isOpenProposal({ ...proposal, status: AssistantToolCallStatus.APPLIED })).toBe(false)
    expect(isOpenProposal(failed)).toBe(false)
  })
})

describe('toolStatusMeta', () => {
  it('每种调用状态都有标签', () => {
    for (const status of Object.values(AssistantToolCallStatus)) {
      expect(toolStatusMeta(call({ status })).label).toBeTruthy()
    }
  })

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
