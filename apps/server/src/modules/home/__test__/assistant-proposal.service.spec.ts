/**
 * @file 创作助手草稿修改提案服务测试
 * @description 验证提案结果的记录（全部应用、部分应用、放弃，重复提交相同决定幂等，已处理或已失效的提案不能再改，未知修改项与非提案记录被拒绝）、同一条回答里只保留最后一份提案、新提案让同一会话的旧提案失效，以及提示词中的提案结果说明。
 */
import { Logger } from '@nestjs/common'
import {
  type AssistantToolCall,
  AssistantMessageRole,
  AssistantMessageStatus,
  AssistantProposalDecision,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantToolTier,
  type VideoDraftProposal,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import {
  AssistantProposalService,
  describeProposalOutcomes,
  supersedeWithinReply,
} from '../assistant/assistant-proposal.service'
import type { AssistantMessageEntity } from '../entities/assistant-message.entity'
import { InMemoryRepository } from './home.fakes'

const CONVERSATION_ID = 'c-1'

const proposal = (): VideoDraftProposal => ({
  baseRevision: 3,
  rationale: '按审核意见修改',
  ops: [
    { op: 'script.update', id: 'o1', title: '新标题', before: { title: '旧标题' } },
    { op: 'shot.remove', id: 'o2', shot: 2 },
  ],
})

const proposalCall = (
  id: string,
  status: AssistantToolCall['status'] = AssistantToolCallStatus.PROPOSED,
): AssistantToolCall => ({
  id,
  toolName: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
  tier: AssistantToolTier.PROPOSAL,
  title: '提出草稿修改',
  args: {},
  status,
  resultSummary: '提案 2 项，基于草稿版本 3',
  warning: null,
  targetSection: null,
  targetRefId: null,
  executedAt: null,
  proposal: proposal(),
})

describe('AssistantProposalService', () => {
  let messages: InMemoryRepository<AssistantMessageEntity>
  let service: AssistantProposalService

  const seedReply = (
    id: string,
    calls: AssistantToolCall[],
    status: AssistantMessageStatus = AssistantMessageStatus.COMPLETED,
  ) =>
    messages.seed({
      id,
      conversationId: CONVERSATION_ID,
      role: AssistantMessageRole.ASSISTANT,
      status,
      toolCalls: calls,
      toolCallsRevision: 0,
    } as Partial<AssistantMessageEntity>)

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    messages = new InMemoryRepository<AssistantMessageEntity>()
    service = new AssistantProposalService(messages as never)
  })

  afterEach(() => jest.restoreAllMocks())

  it('全部应用：状态 applied，记录应用项与草稿版本', async () => {
    seedReply('m1', [proposalCall('t1')])
    const call = await service.record('m1', 't1', {
      decision: AssistantProposalDecision.APPLIED,
      appliedOpIds: ['o2', 'o1'],
      draftRevision: 4,
    })
    expect(call.status).toBe(AssistantToolCallStatus.APPLIED)
    expect(call.proposal).toMatchObject({ appliedOpIds: ['o1', 'o2'], appliedRevision: 4 })
    const stored = messages.rows.get('m1')!
    expect(stored.toolCallsRevision).toBe(1)
    expect(stored.toolCalls[0]?.status).toBe(AssistantToolCallStatus.APPLIED)
  })

  it('提案按消息尝试和实际工具步骤归因，用户重复提交只写一次', async () => {
    const feedback = jest.fn()
    service = new AssistantProposalService(messages as never, { feedback } as never)
    const callId = 'm1-step-3-0'
    seedReply('m1', [proposalCall(callId)])
    messages.rows.get('m1')!.attempt = 2
    const decision = {
      decision: AssistantProposalDecision.APPLIED,
      appliedOpIds: ['o2'],
      draftRevision: 4,
    }
    await service.record('m1', callId, decision)
    await service.record('m1', callId, decision)
    expect(feedback).toHaveBeenCalledTimes(1)
    expect(feedback).toHaveBeenCalledWith(
      { operation: 'answerAssistant', key: 'm1-reply-2-step-3' },
      {
        kind: 'partially-applied',
        revision: 4,
        eventKey: callId,
        metrics: { baseRevision: 3, appliedCount: 1, totalCount: 2 },
      },
    )
  })

  it('部分应用与重复提交：相同决定幂等，不同决定拒绝', async () => {
    seedReply('m1', [proposalCall('t1')])
    const input = {
      decision: AssistantProposalDecision.APPLIED,
      appliedOpIds: ['o1'],
      draftRevision: 4,
    }
    const first = await service.record('m1', 't1', input)
    expect(first.status).toBe(AssistantToolCallStatus.PARTIALLY_APPLIED)
    expect(first.resultSummary).toBe('已应用 1/2 项，保存为草稿版本 4')
    const again = await service.record('m1', 't1', input)
    expect(again.status).toBe(AssistantToolCallStatus.PARTIALLY_APPLIED)
    expect(messages.rows.get('m1')!.toolCallsRevision).toBe(1)
    await expect(
      service.record('m1', 't1', {
        decision: AssistantProposalDecision.DISMISSED,
        appliedOpIds: [],
        draftRevision: 4,
      }),
    ).rejects.toThrow('这份提案已经处理过')
  })

  it('放弃：状态 dismissed，不记录应用项', async () => {
    seedReply('m1', [proposalCall('t1')])
    const call = await service.record('m1', 't1', {
      decision: AssistantProposalDecision.DISMISSED,
      appliedOpIds: [],
      draftRevision: 3,
    })
    expect(call.status).toBe(AssistantToolCallStatus.DISMISSED)
    expect(call.proposal?.appliedOpIds).toBeUndefined()
  })

  it('已失效的提案、未知修改项、非提案记录与未完成的回答都被拒绝', async () => {
    seedReply('m1', [proposalCall('t1', AssistantToolCallStatus.SUPERSEDED)])
    const applied = {
      decision: AssistantProposalDecision.APPLIED,
      appliedOpIds: ['o1'],
      draftRevision: 4,
    }
    await expect(service.record('m1', 't1', applied)).rejects.toThrow('已有更新的提案')

    seedReply('m2', [proposalCall('t1')])
    await expect(service.record('m2', 't1', { ...applied, appliedOpIds: ['o9'] })).rejects.toThrow(
      '提案中没有这些修改项：o9',
    )
    await expect(service.record('m2', 'missing', applied)).rejects.toBeInstanceOf(BusinessException)

    seedReply('m3', [proposalCall('t1')], AssistantMessageStatus.RUNNING)
    await expect(service.record('m3', 't1', applied)).rejects.toThrow('只能处理已完成回答上的提案')
    expect(messages.rows.get('m2')!.toolCalls[0]?.status).toBe(AssistantToolCallStatus.PROPOSED)
  })

  it('同一条回答里只保留最后一份提案', () => {
    const calls = supersedeWithinReply([proposalCall('t1'), proposalCall('t2')])
    expect(calls.map(call => call.status)).toEqual([
      AssistantToolCallStatus.SUPERSEDED,
      AssistantToolCallStatus.PROPOSED,
    ])
  })

  it('新提案让同一会话中之前未处理的提案失效，已处理的不变', async () => {
    seedReply('m1', [proposalCall('t1')])
    seedReply('m2', [proposalCall('t1', AssistantToolCallStatus.APPLIED)])
    seedReply('m3', [proposalCall('t1')])
    await service.supersedeEarlier(CONVERSATION_ID, 'm3')
    expect(messages.rows.get('m1')!.toolCalls[0]?.status).toBe(AssistantToolCallStatus.SUPERSEDED)
    expect(messages.rows.get('m2')!.toolCalls[0]?.status).toBe(AssistantToolCallStatus.APPLIED)
    expect(messages.rows.get('m3')!.toolCalls[0]?.status).toBe(AssistantToolCallStatus.PROPOSED)
  })

  it('提示词说明最近提案的处理结果', () => {
    const partial = {
      ...proposalCall('t1', AssistantToolCallStatus.PARTIALLY_APPLIED),
      proposal: { ...proposal(), appliedOpIds: ['o1'], appliedRevision: 4 },
    }
    const lines = describeProposalOutcomes([
      { toolCalls: [proposalCall('t0', AssistantToolCallStatus.DISMISSED)] },
      { toolCalls: null },
      { toolCalls: [partial] },
    ])
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('用户放弃了')
    expect(lines[1]).toContain('用户应用了 o1')
    expect(lines[1]).toContain('没有应用 o2')
    expect(lines[1]).toContain('草稿版本 4')
  })
})
