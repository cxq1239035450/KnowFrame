/**
 * @file 首页助手待确认单确认服务
 * @description 确认执行或取消回答中的 L2 待确认单，供确认接口（点击卡片）与回答任务（用户回复“确认执行”/“取消”）共用。文字回复只能确认恰好一张且不是对外发布的待确认单：有多张或是发布成片时不执行，返回需要点击卡片确认的单；文字取消仍可一次取消全部。以消息的 toolCallsRevision 作乐观锁：先把待确认单原子地改为 confirmed（“正在执行”）再调用业务服务，并发的重复确认看到已确认的状态直接返回，保证同一张单不会被执行两次；执行完成后带锁回写结果，失败的单可以再次确认。
 */
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  type AssistantToolCall,
  AssistantToolCallStatus,
  AssistantToolDecision,
  AssistantToolTier,
  AssistantMessageRole,
  AssistantMessageStatus,
  canConfirmTicketsByText,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { AssistantMessageEntity } from '../entities/assistant-message.entity'
import { HomeToolRegistry } from '../tools/home-tool.registry'
import { toStoredToolCalls } from './assistant.mapper'

/** 乐观锁冲突时的最大重试次数 */
const MAX_LOCK_RETRIES = 5

const EXECUTING_SUMMARY = '已确认，正在执行…'
const CANCELLED_SUMMARY = '已取消，未执行'

const CONFIRM_COMMANDS = new Set([
  '确认执行',
  '确认',
  '确定',
  '执行',
  '确认执行吧',
  '好的执行',
  'confirm',
  'yes',
])
const CANCEL_COMMANDS = new Set(['取消', '取消执行', '不执行', '不用了', '算了', 'cancel', 'no'])

/** 用户整句话就是确认或取消指令时返回对应决定，否则返回 null */
export function parseToolDecisionCommand(content: string): AssistantToolDecision | null {
  const text = content
    .trim()
    .toLowerCase()
    .replace(/[\s，。！!？?,.、~～]/g, '')
  if (CONFIRM_COMMANDS.has(text)) return AssistantToolDecision.CONFIRM
  if (CANCEL_COMMANDS.has(text)) return AssistantToolDecision.CANCEL
  return null
}

/** 文字回复的处理结果：已按决定处理，或因不允许文字确认而未执行、需要用户点击卡片 */
export type TextDecisionOutcome =
  | { kind: 'decided'; results: AssistantToolCall[] }
  | { kind: 'click-required'; tickets: AssistantToolCall[] }

export const isPendingTicket = (call: AssistantToolCall): boolean =>
  call.tier === AssistantToolTier.L2 && call.status === AssistantToolCallStatus.PENDING_CONFIRMATION

@Injectable()
export class AssistantToolConfirmService {
  private readonly logger = new Logger(AssistantToolConfirmService.name)

  constructor(
    @InjectRepository(AssistantMessageEntity)
    private readonly messageRepository: Repository<AssistantMessageEntity>,
    private readonly registry: HomeToolRegistry,
  ) {}

  /** 确认或取消一张待确认单，返回处理后的记录；重复确认已确认的单、重复取消已取消的单幂等返回 */
  async decide(
    messageId: string,
    toolCallId: string,
    decision: AssistantToolDecision,
  ): Promise<AssistantToolCall> {
    for (let attempt = 0; attempt < MAX_LOCK_RETRIES; attempt++) {
      const message = await this.findCompletedOrFail(messageId)
      const call = message.toolCalls.find(item => item.id === toolCallId)
      if (!call) throw BusinessException.notFound('待确认单', `${messageId}:${toolCallId}`)
      if (call.tier !== AssistantToolTier.L2) {
        throw BusinessException.invalidState('只有 L2 待确认单需要确认或取消')
      }

      if (decision === AssistantToolDecision.CANCEL) {
        if (call.status === AssistantToolCallStatus.CANCELLED) return call
        if (call.status === AssistantToolCallStatus.CONFIRMED) {
          throw BusinessException.invalidState('该操作已确认执行，不能取消')
        }
        const cancelled: AssistantToolCall = {
          ...call,
          status: AssistantToolCallStatus.CANCELLED,
          resultSummary: CANCELLED_SUMMARY,
          executedAt: null,
        }
        if (await this.replaceCall(message, cancelled)) {
          this.logger.log({ msg: '已取消待确认单', messageId, toolCallId, toolName: call.toolName })
          return cancelled
        }
        continue
      }

      if (call.status === AssistantToolCallStatus.CONFIRMED) return call
      if (call.status === AssistantToolCallStatus.CANCELLED) {
        throw BusinessException.invalidState('该操作已取消，不能再执行')
      }
      const claimed: AssistantToolCall = {
        ...call,
        status: AssistantToolCallStatus.CONFIRMED,
        resultSummary: EXECUTING_SUMMARY,
        executedAt: null,
      }
      if (!(await this.replaceCall(message, claimed))) continue

      const result = await this.registry.executeConfirmed(call)
      await this.writeResult(messageId, result)
      this.logger.log({
        msg: '已执行待确认单',
        messageId,
        toolCallId,
        toolName: call.toolName,
        status: result.status,
      })
      return result
    }
    throw BusinessException.invalidState('待确认单正在被其他请求处理，请刷新后重试')
  }

  /**
   * 处理用户的文字确认或取消：取消时取消全部待确认单；确认时只有恰好一张且允许文字确认的单才执行，
   * 否则不执行任何单，返回需要点击卡片确认的单
   */
  async decideByText(
    messageId: string,
    decision: AssistantToolDecision,
  ): Promise<TextDecisionOutcome> {
    const message = await this.findCompletedOrFail(messageId)
    const pending = message.toolCalls.filter(isPendingTicket)
    if (
      decision === AssistantToolDecision.CONFIRM &&
      pending.length > 0 &&
      !canConfirmTicketsByText(pending)
    ) {
      return { kind: 'click-required', tickets: pending }
    }
    const results: AssistantToolCall[] = []
    for (const call of pending) {
      results.push(await this.decide(messageId, call.id, decision))
    }
    return { kind: 'decided', results }
  }

  private async findCompletedOrFail(messageId: string): Promise<AssistantMessageEntity> {
    const message = await this.messageRepository.findOne({ where: { id: messageId } })
    if (!message || message.role !== AssistantMessageRole.ASSISTANT) {
      throw BusinessException.notFound('助手回答', messageId)
    }
    if (message.status !== AssistantMessageStatus.COMPLETED) {
      throw BusinessException.invalidState('只能处理已完成回答上的待确认单')
    }
    return message
  }

  /** 带乐观锁替换一条记录；被其他请求抢先修改时返回 false */
  private async replaceCall(
    message: AssistantMessageEntity,
    next: AssistantToolCall,
  ): Promise<boolean> {
    const toolCalls = message.toolCalls.map(item => (item.id === next.id ? next : item))
    const result = await this.messageRepository.update(
      { id: message.id, toolCallsRevision: message.toolCallsRevision },
      {
        toolCalls: toStoredToolCalls(toolCalls),
        toolCallsRevision: message.toolCallsRevision + 1,
      },
    )
    return Boolean(result.affected)
  }

  /** 执行结果必须写回；期间其他单被修改导致锁冲突时重新读取后再写 */
  private async writeResult(messageId: string, result: AssistantToolCall): Promise<void> {
    for (let attempt = 0; attempt < MAX_LOCK_RETRIES; attempt++) {
      const message = await this.messageRepository.findOne({ where: { id: messageId } })
      if (!message) return
      if (await this.replaceCall(message, result)) return
    }
    this.logger.error({ msg: '回写待确认单执行结果失败', messageId, toolCallId: result.id })
  }
}
