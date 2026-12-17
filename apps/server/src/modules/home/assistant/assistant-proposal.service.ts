/**
 * @file 创作助手草稿修改提案服务
 * @description 记录用户对草稿修改提案的处理结果（全部应用、部分应用或放弃；草稿本身已由页面通过视频草稿保存接口写入，这里只校验并记录应用了哪些修改项与保存后的草稿版本），以及让同一会话中未处理的旧提案失效（新回答登记了提案后，之前回答里仍为 proposed 的提案改为 superseded；同一条回答里多次提案时只保留最后一份）；并把最近的提案结果整理成提示词中的说明，让助手下一轮知道用户的选择。沿用消息的 toolCallsRevision 乐观锁，与待确认单确认互不覆盖。
 */
import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { assistantReplyJobId } from './assistant.jobs'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  type AssistantToolCall,
  AgentFeedbackKind,
  AgentOperation,
  AssistantMessageRole,
  AssistantMessageStatus,
  AssistantProposalDecision,
  AssistantToolCallStatus,
  AssistantToolTier,
  describeDraftPatchOp,
  ErrorCode,
  type RecordAssistantProposalRequest,
  type VideoDraftProposal,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { AssistantMessageEntity } from '../entities/assistant-message.entity'
import { toStoredToolCalls } from './assistant.mapper'

const MAX_LOCK_RETRIES = 5
/** 提示词中最多回顾的提案数 */
const PROMPT_PROPOSALS = 5

const SUPERSEDED_SUMMARY = '已有更新的提案，这份提案不再处理'
const DISMISSED_SUMMARY = '用户放弃了这份提案'

export const isOpenProposal = (call: AssistantToolCall): boolean =>
  call.tier === AssistantToolTier.PROPOSAL && call.status === AssistantToolCallStatus.PROPOSED

const supersede = (call: AssistantToolCall): AssistantToolCall => ({
  ...call,
  status: AssistantToolCallStatus.SUPERSEDED,
  resultSummary: SUPERSEDED_SUMMARY,
})

/** 同一条回答里多次提案时只保留最后一份 */
export function supersedeWithinReply(calls: readonly AssistantToolCall[]): AssistantToolCall[] {
  const last = calls.findLastIndex(isOpenProposal)
  return calls.map((call, index) =>
    index !== last && isOpenProposal(call) ? supersede(call) : call,
  )
}

function describeOutcome(call: AssistantToolCall): string | null {
  const proposal = call.proposal
  if (!proposal) return null
  const head = `- 提案（基于草稿版本 ${proposal.baseRevision}，${proposal.ops.length} 项）：`
  const applied = new Set(proposal.appliedOpIds ?? [])
  const list = (ops: typeof proposal.ops) =>
    ops.map(op => `${op.id} ${describeDraftPatchOp(op)}`).join('；')
  switch (call.status) {
    case AssistantToolCallStatus.PROPOSED:
      return `${head}用户还没有处理`
    case AssistantToolCallStatus.APPLIED:
      return `${head}用户已全部应用，保存为草稿版本 ${proposal.appliedRevision ?? '未知'}`
    case AssistantToolCallStatus.PARTIALLY_APPLIED:
      return `${head}用户应用了 ${list(proposal.ops.filter(op => applied.has(op.id)))}，没有应用 ${list(
        proposal.ops.filter(op => !applied.has(op.id)),
      )}（保存为草稿版本 ${proposal.appliedRevision ?? '未知'}）`
    case AssistantToolCallStatus.DISMISSED:
      return `${head}用户放弃了，没有应用任何修改`
    case AssistantToolCallStatus.SUPERSEDED:
      return `${head}已被之后的提案取代`
    default:
      return null
  }
}

/** 最近几份提案的处理结果（由旧到新），messages 由旧到新 */
export function describeProposalOutcomes(
  messages: ReadonlyArray<{ toolCalls: readonly AssistantToolCall[] | null }>,
): string[] {
  return messages
    .flatMap(message => message.toolCalls ?? [])
    .map(describeOutcome)
    .filter((line): line is string => line !== null)
    .slice(-PROMPT_PROPOSALS)
}

@Injectable()
export class AssistantProposalService {
  private readonly logger = new Logger(AssistantProposalService.name)

  constructor(
    @InjectRepository(AssistantMessageEntity)
    private readonly messageRepository: Repository<AssistantMessageEntity>,
    @Optional() private readonly trace?: AgentTraceService,
  ) {}

  /** 记录处理结果；重复提交相同的决定幂等返回，已处理或已失效的提案不能再改 */
  async record(
    messageId: string,
    toolCallId: string,
    input: RecordAssistantProposalRequest,
  ): Promise<AssistantToolCall> {
    for (let attempt = 0; attempt < MAX_LOCK_RETRIES; attempt++) {
      const message = await this.messageRepository.findOne({ where: { id: messageId } })
      if (!message || message.role !== AssistantMessageRole.ASSISTANT)
        throw BusinessException.notFound('助手回答', messageId)
      if (message.status !== AssistantMessageStatus.COMPLETED)
        throw BusinessException.invalidState('只能处理已完成回答上的提案')
      const call = message.toolCalls.find(item => item.id === toolCallId)
      if (!call?.proposal || call.tier !== AssistantToolTier.PROPOSAL)
        throw BusinessException.notFound('修改提案', `${messageId}:${toolCallId}`)
      const next = this.decided(call, call.proposal, input)
      if (call.status !== AssistantToolCallStatus.PROPOSED) {
        if (call.status === next.status && call.proposal.appliedRevision === input.draftRevision)
          return call
        throw BusinessException.invalidState(
          call.status === AssistantToolCallStatus.SUPERSEDED
            ? '已有更新的提案，这份提案不能再处理'
            : '这份提案已经处理过',
        )
      }
      if (await this.replaceCalls(message, [next])) {
        await this.recordFeedback(message, next)
        this.logger.log({
          msg: '已记录修改提案结果',
          messageId,
          toolCallId,
          status: next.status,
          appliedOps: input.appliedOpIds.length,
          totalOps: call.proposal.ops.length,
          draftRevision: input.draftRevision,
        })
        return next
      }
    }
    throw BusinessException.invalidState('提案正在被其他请求处理，请刷新后重试')
  }

  private async recordFeedback(
    message: AssistantMessageEntity,
    call: AssistantToolCall,
  ): Promise<void> {
    // 每轮可能有多个工具，仅按服务端分配的工具 ID 找到产生提案的那一步。
    const step = call.id.match(/^(.*)-step-([1-9]\d*)-\d+$/)
    if (!call.proposal || !step || step[1] !== message.id) return
    const key = assistantReplyJobId(message.id, message.attempt) + '-step-' + step[2]
    const kind =
      call.status === AssistantToolCallStatus.APPLIED
        ? AgentFeedbackKind.APPLIED
        : call.status === AssistantToolCallStatus.PARTIALLY_APPLIED
          ? AgentFeedbackKind.PARTIALLY_APPLIED
          : AgentFeedbackKind.DISMISSED
    await this.trace?.feedback(
      { operation: AgentOperation.ANSWER_ASSISTANT, key },
      {
        eventKey: call.id,
        kind,
        revision: call.proposal.appliedRevision ?? call.proposal.baseRevision,
        metrics: {
          appliedCount: call.proposal.appliedOpIds?.length ?? 0,
          totalCount: call.proposal.ops.length,
          baseRevision: call.proposal.baseRevision,
        },
      },
    )
  }

  /** 新回答登记了提案后，让同一会话中之前仍未处理的提案失效 */
  async supersedeEarlier(conversationId: string, latestMessageId: string): Promise<void> {
    const messages = await this.messageRepository.find({
      where: {
        conversationId,
        role: AssistantMessageRole.ASSISTANT,
        status: AssistantMessageStatus.COMPLETED,
      },
    })
    for (const message of messages) {
      if (message.id === latestMessageId || !message.toolCalls.some(isOpenProposal)) continue
      await this.supersedeIn(message)
    }
  }

  private async supersedeIn(message: AssistantMessageEntity): Promise<void> {
    let current: AssistantMessageEntity | null = message
    for (let attempt = 0; current && attempt < MAX_LOCK_RETRIES; attempt++) {
      const open = current.toolCalls.filter(isOpenProposal)
      if (!open.length) return
      if (await this.replaceCalls(current, open.map(supersede))) return
      current = await this.messageRepository.findOne({ where: { id: message.id } })
    }
    this.logger.warn({ msg: '旧提案失效标记失败', messageId: message.id })
  }

  private decided(
    call: AssistantToolCall,
    proposal: VideoDraftProposal,
    input: RecordAssistantProposalRequest,
  ): AssistantToolCall {
    const known = new Set(proposal.ops.map(op => op.id))
    const unknown = input.appliedOpIds.filter(id => !known.has(id))
    if (unknown.length)
      throw new BusinessException(
        ErrorCode.VALIDATION_FAILED,
        `提案中没有这些修改项：${unknown.join('、')}`,
        HttpStatus.BAD_REQUEST,
      )
    const appliedOpIds = proposal.ops
      .filter(op => input.appliedOpIds.includes(op.id))
      .map(op => op.id)
    const dismissed = input.decision === AssistantProposalDecision.DISMISSED
    const status = dismissed
      ? AssistantToolCallStatus.DISMISSED
      : appliedOpIds.length === proposal.ops.length
        ? AssistantToolCallStatus.APPLIED
        : AssistantToolCallStatus.PARTIALLY_APPLIED
    return {
      ...call,
      status,
      resultSummary: dismissed
        ? DISMISSED_SUMMARY
        : `已应用 ${appliedOpIds.length}/${proposal.ops.length} 项，保存为草稿版本 ${input.draftRevision}`,
      executedAt: new Date().toISOString(),
      proposal: {
        ...proposal,
        ...(!dismissed && { appliedOpIds, appliedRevision: input.draftRevision }),
      },
    }
  }

  /** 带乐观锁替换记录；被其他请求抢先修改时返回 false */
  private async replaceCalls(
    message: AssistantMessageEntity,
    next: readonly AssistantToolCall[],
  ): Promise<boolean> {
    const byId = new Map(next.map(call => [call.id, call]))
    const result = await this.messageRepository.update(
      { id: message.id, toolCallsRevision: message.toolCallsRevision },
      {
        toolCalls: toStoredToolCalls(message.toolCalls.map(call => byId.get(call.id) ?? call)),
        toolCallsRevision: message.toolCallsRevision + 1,
      },
    )
    return Boolean(result.affected)
  }
}
