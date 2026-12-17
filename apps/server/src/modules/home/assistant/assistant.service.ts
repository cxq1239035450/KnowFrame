/**
 * @file 首页助手会话服务
 * @description 首页 Agent 对话的会话列表（只含首页会话）、详情、删除，打开视频生成任务的创作助手会话（同一任务只有一个），新建脚本会话的新建、保存脚本要点（回答执行中时拒绝，避免与工具写入互相覆盖）与任务创建后转为该任务的创作助手会话（只能从新建脚本会话转换一次，任务须属于当前企业且还没有创作助手会话），发送消息（新建脚本会话可附带要点卡片的当前内容，先保存再投递回答；其他会话不接受要点）、重新回答、记录旧版建议操作的确认执行结果，确认或取消回答中的 L2 待确认单，以及记录草稿修改提案的处理结果：发送时写入用户消息与一条 running 的回答占位，再按确定性 jobId 投递 assistant 队列，由 worker 异步回答；同一会话同时只能有一条回答在执行，队列中已没有对应任务的回答视为中断，发送新消息时把它标记为失败，也可以重新回答。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { HttpStatus, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import {
  ASSISTANT_TITLE_MAX_CHARS,
  type AssistantAction,
  AssistantActionExecutionStatus,
  AssistantActionType,
  type AssistantConversation,
  type AssistantConversationDetail,
  type AssistantConversationListQuery,
  AssistantConversationScope,
  type ConfirmAssistantToolCallRequest,
  type ConvertAssistantConversationScopeRequest,
  type CreateVideoBriefConversationRequest,
  EMPTY_VIDEO_BRIEF_STATE,
  ErrorCode,
  AssistantMessageRole,
  AssistantMessageStatus,
  type PageResult,
  type RecordAssistantActionExecutionRequest,
  type RecordAssistantProposalRequest,
  type SendAssistantMessageRequest,
  type VideoBriefState,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { VideoDraftAssistantService } from '@modules/video/studio/video-draft-assistant.service'
import { isUniqueViolation } from '@utils/db-error.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { isLiveJobState, toErrorMessage } from '@utils/queue-job.util'
import { AssistantConversationEntity } from '../entities/assistant-conversation.entity'
import { AssistantMessageEntity } from '../entities/assistant-message.entity'
import { AssistantProposalService } from './assistant-proposal.service'
import { AssistantToolConfirmService } from './assistant-tool-confirm.service'
import { AssistantVideoBriefService } from './video-brief.service'
import { type AssistantReplyJobData, assistantReplyJobId } from './assistant.jobs'
import {
  IDLE_RUNTIME,
  type MessageRuntime,
  toAssistantConversationDetail,
  toAssistantConversationView,
  toAssistantMessageView,
} from './assistant.mapper'

/** 已由 SendAssistantMessageRequestSchema 校验并补齐默认值；brief 只有新建脚本会话才会带上 */
type SendInput = Required<Omit<SendAssistantMessageRequest, 'brief'>> & {
  brief?: VideoBriefState
}

const INTERRUPTED_ERROR = '回答已中断，请重新回答'

/** 新建脚本会话在发送第一条消息前的标题 */
export const VIDEO_BRIEF_DEFAULT_TITLE = '新建脚本'

const briefNotAccepted = (): BusinessException =>
  new BusinessException(
    ErrorCode.VALIDATION_FAILED,
    '只有新建脚本会话可以附带脚本要点',
    HttpStatus.BAD_REQUEST,
  )

/** 会话标题：取第一条消息的第一行，压缩空白后截断 */
export function toConversationTitle(content: string): string {
  const line = (content.split('\n').find(item => item.trim()) ?? content)
    .trim()
    .replace(/\s+/g, ' ')
  const chars = Array.from(line)
  return chars.length > ASSISTANT_TITLE_MAX_CHARS
    ? `${chars.slice(0, ASSISTANT_TITLE_MAX_CHARS).join('')}…`
    : line
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name)

  constructor(
    @InjectRepository(AssistantConversationEntity)
    private readonly conversationRepository: Repository<AssistantConversationEntity>,
    @InjectRepository(AssistantMessageEntity)
    private readonly messageRepository: Repository<AssistantMessageEntity>,
    @InjectQueue(QueueName.ASSISTANT)
    private readonly assistantQueue: Queue<AssistantReplyJobData>,
    private readonly toolConfirm: AssistantToolConfirmService,
    private readonly drafts: VideoDraftAssistantService,
    private readonly proposals: AssistantProposalService,
    private readonly briefs: AssistantVideoBriefService,
  ) {}

  /** 首页会话列表；创作助手会话只在对应任务里打开，不出现在这里 */
  async list(query: AssistantConversationListQuery): Promise<PageResult<AssistantConversation>> {
    const [conversations, total] = await this.conversationRepository.findAndCount({
      where: { scopeKind: AssistantConversationScope.GLOBAL },
      order: { lastMessageAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(conversations.map(toAssistantConversationView), total, query)
  }

  async get(id: string): Promise<AssistantConversationDetail> {
    const conversation = await this.findConversationOrFail(id)
    const messages = await this.messagesOf(id)
    const views = await Promise.all(
      messages.map(async message => toAssistantMessageView(message, await this.runtimeOf(message))),
    )
    return toAssistantConversationDetail(conversation, views)
  }

  /** 打开视频生成任务的创作助手会话：同一任务只有一个，没有时新建；并发新建时以先写入的为准 */
  async getOrCreateForVideoGeneration(generationId: string): Promise<AssistantConversationDetail> {
    const where = {
      scopeKind: AssistantConversationScope.VIDEO_GENERATION,
      scopeId: generationId,
    }
    const existing = await this.conversationRepository.findOne({ where })
    if (existing) return this.get(existing.id)

    const title = toConversationTitle(await this.drafts.titleOf(generationId))
    const conversation = this.conversationRepository.create({
      id: randomUUID(),
      title,
      ...where,
      lastMessageAt: new Date(),
    })
    try {
      await this.conversationRepository.insert(conversation)
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const winner = await this.conversationRepository.findOne({ where })
      if (!winner) throw error
      return this.get(winner.id)
    }
    this.logger.log({
      msg: '已创建创作助手会话',
      conversationId: conversation.id,
      generationId,
    })
    return this.get(conversation.id)
  }

  /** 新建一个新建脚本会话（没有消息），可带入表单中已填的要点 */
  async createForVideoBrief(
    input: CreateVideoBriefConversationRequest,
  ): Promise<AssistantConversationDetail> {
    const conversation = this.conversationRepository.create({
      id: randomUUID(),
      title: VIDEO_BRIEF_DEFAULT_TITLE,
      scopeKind: AssistantConversationScope.VIDEO_BRIEF,
      scopeId: null,
      brief: input.brief ?? EMPTY_VIDEO_BRIEF_STATE,
      lastMessageAt: new Date(),
    })
    await this.conversationRepository.insert(conversation)
    this.logger.log({ msg: '已创建新建脚本会话', conversationId: conversation.id })
    return this.get(conversation.id)
  }

  /** 保存用户在要点卡片上的修改；回答执行中时返回 409，避免与工具写入互相覆盖 */
  async updateBrief(id: string, brief: VideoBriefState): Promise<AssistantConversation> {
    const conversation = await this.findConversationOrFail(id)
    if (conversation.scopeKind !== AssistantConversationScope.VIDEO_BRIEF)
      throw BusinessException.invalidState('只有新建脚本会话可以修改脚本要点')
    await this.assertNoRunningReply(id, '助手正在回答，请等回答完成后再修改要点')
    await this.briefs.save(id, brief)
    return toAssistantConversationView(await this.findConversationOrFail(id))
  }

  /**
   * 任务创建后把新建脚本会话转为该任务的创作助手会话，消息全部保留；要点留在会话上备查，之后不再返回。
   * 只能从新建脚本会话转换一次；任务须属于当前企业，且还没有创作助手会话。
   */
  async convertScope(
    id: string,
    input: ConvertAssistantConversationScopeRequest,
  ): Promise<AssistantConversation> {
    const conversation = await this.findConversationOrFail(id)
    if (conversation.scopeKind !== AssistantConversationScope.VIDEO_BRIEF)
      throw BusinessException.invalidState('只有新建脚本会话可以转为任务会话，且只能转换一次')
    await this.assertNoRunningReply(id, '助手正在回答，请等回答完成后再创建任务会话')
    await this.drafts.titleOf(input.scopeId)
    const target = { scopeKind: input.scope, scopeId: input.scopeId }
    if (await this.conversationRepository.findOne({ where: target }))
      throw BusinessException.invalidState('该任务已经有创作助手会话')
    let affected: number | undefined
    try {
      const result = await this.conversationRepository.update(
        { id, scopeKind: AssistantConversationScope.VIDEO_BRIEF },
        target,
      )
      affected = result.affected
    } catch (error) {
      if (isUniqueViolation(error)) throw BusinessException.invalidState('该任务已经有创作助手会话')
      throw error
    }
    if (!affected)
      throw BusinessException.invalidState('只有新建脚本会话可以转为任务会话，且只能转换一次')
    this.logger.log({
      msg: '新建脚本会话已转为创作助手会话',
      conversationId: id,
      generationId: input.scopeId,
    })
    return toAssistantConversationView(await this.findConversationOrFail(id))
  }

  /** 新建会话并发送第一条消息 */
  async create(input: SendInput): Promise<AssistantConversationDetail> {
    if (input.brief) throw briefNotAccepted()
    const conversation = this.conversationRepository.create({
      id: randomUUID(),
      title: toConversationTitle(input.content),
      scopeKind: AssistantConversationScope.GLOBAL,
      scopeId: null,
      lastMessageAt: new Date(),
    })
    await this.conversationRepository.insert(conversation)
    this.logger.log({ msg: '已创建助手会话', conversationId: conversation.id })
    await this.appendTurn(conversation.id, input)
    return this.get(conversation.id)
  }

  /** 在会话中发送一条消息；上一条回答仍在执行时返回 409 */
  async send(conversationId: string, input: SendInput): Promise<AssistantConversationDetail> {
    const conversation = await this.findConversationOrFail(conversationId)
    const isBrief = conversation.scopeKind === AssistantConversationScope.VIDEO_BRIEF
    if (input.brief && !isBrief) throw briefNotAccepted()
    const messages = await this.messagesOf(conversationId)
    for (const message of messages) {
      if (message.status !== AssistantMessageStatus.RUNNING) continue
      if ((await this.runtimeOf(message)).running) {
        throw BusinessException.invalidState('上一条回答还没有完成，请稍后再发送')
      }
      await this.messageRepository.update(
        { id: message.id, attempt: message.attempt, status: AssistantMessageStatus.RUNNING },
        { status: AssistantMessageStatus.FAILED, error: INTERRUPTED_ERROR },
      )
    }
    if (isBrief) {
      if (input.brief) await this.briefs.save(conversationId, input.brief)
      if (!messages.length) {
        await this.conversationRepository.update(
          { id: conversationId },
          { title: toConversationTitle(input.content) },
        )
      }
    }
    await this.appendTurn(conversationId, input, messages.at(-1)?.createdAt)
    return this.get(conversationId)
  }

  /** 重新回答会话中最后一条回答；仍在执行或已完成时返回 409 */
  async retry(messageId: string): Promise<AssistantConversationDetail> {
    const message = await this.messageRepository.findOne({ where: { id: messageId } })
    if (!message || message.role !== AssistantMessageRole.ASSISTANT) {
      throw BusinessException.notFound('助手回答', messageId)
    }
    const messages = await this.messagesOf(message.conversationId)
    if (messages[messages.length - 1]?.id !== message.id) {
      throw BusinessException.invalidState('只能重新回答会话中的最后一条消息')
    }
    const { running } = await this.runtimeOf(message)
    if (running) throw BusinessException.invalidState('回答正在进行中，请稍后再试')
    if (message.status === AssistantMessageStatus.COMPLETED) {
      throw BusinessException.invalidState('这条回答已经完成')
    }

    const attempt = message.attempt + 1
    const result = await this.messageRepository.update(
      { id: message.id, attempt: message.attempt },
      {
        status: AssistantMessageStatus.RUNNING,
        attempt,
        content: '',
        actions: [],
        toolCalls: [],
        toolCallsRevision: message.toolCallsRevision + 1,
        error: null,
        engine: null,
      },
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该回答已被其他请求重新提交，请刷新后重试')
    }
    await this.enqueue(message.id, attempt)
    await this.touch(message.conversationId)
    return this.get(message.conversationId)
  }

  /** 记录用户在对话中确认执行某条建议操作后的状态与结果摘要；已成功执行过的操作幂等返回 */
  async recordActionExecution(
    messageId: string,
    actionIndex: number,
    input: RecordAssistantActionExecutionRequest,
  ): Promise<AssistantConversationDetail> {
    const message = await this.messageRepository.findOne({ where: { id: messageId } })
    if (!message || message.role !== AssistantMessageRole.ASSISTANT) {
      throw BusinessException.notFound('助手回答', messageId)
    }
    if (message.status !== AssistantMessageStatus.COMPLETED) {
      throw BusinessException.invalidState('只能记录已完成回答上的操作结果')
    }
    const target = message.actions[actionIndex]
    if (!target) {
      throw BusinessException.notFound('建议操作', `${messageId}:${actionIndex}`)
    }
    if (target.type === AssistantActionType.NAVIGATE) {
      throw BusinessException.invalidState('页面跳转操作无需记录执行结果')
    }
    if (target.execution.status === AssistantActionExecutionStatus.SUCCEEDED) {
      if (input.status === AssistantActionExecutionStatus.SUCCEEDED) {
        return this.get(message.conversationId)
      }
      throw BusinessException.invalidState('该建议操作已成功执行，不能覆盖为失败')
    }

    const nextActions: AssistantAction[] = message.actions.map((action, index) =>
      index === actionIndex && action.type !== AssistantActionType.NAVIGATE
        ? {
            ...action,
            execution: {
              status: input.status,
              resultSummary: input.resultSummary,
              executedAt: new Date().toISOString(),
            },
          }
        : action,
    )
    await this.messageRepository.update(
      { id: message.id, status: AssistantMessageStatus.COMPLETED, attempt: message.attempt },
      { actions: nextActions },
    )
    this.logger.log({
      msg: '已记录建议操作执行状态',
      messageId,
      actionIndex,
      actionType: target.type,
      status: input.status,
    })
    return this.get(message.conversationId)
  }

  /** 确认执行或取消回答中的一张 L2 待确认单；同一张单并发确认只会执行一次 */
  async confirmToolCall(
    messageId: string,
    toolCallId: string,
    input: ConfirmAssistantToolCallRequest,
  ): Promise<AssistantConversationDetail> {
    const message = await this.messageRepository.findOne({ where: { id: messageId } })
    if (!message || message.role !== AssistantMessageRole.ASSISTANT) {
      throw BusinessException.notFound('助手回答', messageId)
    }
    await this.toolConfirm.decide(messageId, toolCallId, input.decision)
    return this.get(message.conversationId)
  }

  async recordProposal(
    messageId: string,
    toolCallId: string,
    input: RecordAssistantProposalRequest,
  ): Promise<AssistantConversationDetail> {
    const message = await this.messageRepository.findOne({ where: { id: messageId } })
    if (!message || message.role !== AssistantMessageRole.ASSISTANT) {
      throw BusinessException.notFound('助手回答', messageId)
    }
    await this.proposals.record(messageId, toolCallId, input)
    return this.get(message.conversationId)
  }

  async remove(id: string): Promise<void> {
    await this.findConversationOrFail(id)
    // 执行中的回答任务找不到消息时直接跳过
    await this.conversationRepository.delete({ id })
    this.logger.log({ msg: '已删除助手会话', conversationId: id })
  }

  /** 写入用户消息与 running 的回答占位，再投递回答任务 */
  private async appendTurn(
    conversationId: string,
    input: SendInput,
    previous?: Date,
  ): Promise<void> {
    // 消息按 createdAt、UUID 排序。连续提交或中断后快速重发时，下一问仍须晚于上一轮回答占位。
    const askedAt = new Date(Math.max(Date.now(), (previous?.getTime() ?? 0) + 1))
    const repliedAt = new Date(askedAt.getTime() + 1)
    const question = this.messageRepository.create({
      id: randomUUID(),
      conversationId,
      role: AssistantMessageRole.USER,
      content: input.content,
      status: AssistantMessageStatus.COMPLETED,
      error: null,
      engine: null,
      actions: [],
      toolCalls: [],
      toolCallsRevision: 0,
      timeZone: input.timeZone,
      attempt: 0,
      createdAt: askedAt,
    })
    const reply = this.messageRepository.create({
      id: randomUUID(),
      conversationId,
      role: AssistantMessageRole.ASSISTANT,
      content: '',
      status: AssistantMessageStatus.RUNNING,
      error: null,
      engine: null,
      actions: [],
      toolCalls: [],
      toolCallsRevision: 0,
      timeZone: input.timeZone,
      attempt: 1,
      createdAt: repliedAt,
    })
    await this.messageRepository.insert(question)
    await this.messageRepository.insert(reply)
    await this.touch(conversationId)
    await this.enqueue(reply.id, reply.attempt)
  }

  private async assertNoRunningReply(conversationId: string, message: string): Promise<void> {
    const messages = await this.messageRepository.find({
      where: { conversationId, status: AssistantMessageStatus.RUNNING },
    })
    for (const item of messages) {
      if ((await this.runtimeOf(item)).running) throw BusinessException.invalidState(message)
    }
  }

  private async enqueue(messageId: string, attempt: number): Promise<void> {
    const jobId = assistantReplyJobId(messageId, attempt)
    try {
      // Agent 回答耗时长，失败后由用户决定是否重新回答，不自动重试
      await this.assistantQueue.add(JobName.ASSISTANT_REPLY, workspaceJob({ messageId, attempt }), {
        ...DEFAULT_JOB_OPTIONS,
        attempts: 1,
        jobId,
      })
    } catch (error) {
      await this.messageRepository.update(
        { id: messageId, attempt, status: AssistantMessageStatus.RUNNING },
        { status: AssistantMessageStatus.FAILED, error: toErrorMessage(error, '下发任务失败：') },
      )
      throw error
    }
    this.logger.log({ msg: '已提交助手回答任务', messageId, attempt, jobId })
  }

  private async touch(conversationId: string): Promise<void> {
    await this.conversationRepository.update({ id: conversationId }, { lastMessageAt: new Date() })
  }

  private messagesOf(conversationId: string): Promise<AssistantMessageEntity[]> {
    return this.messageRepository.find({
      where: { conversationId },
      order: { createdAt: 'ASC', id: 'ASC' },
    })
  }

  private async findConversationOrFail(id: string): Promise<AssistantConversationEntity> {
    const conversation = await this.conversationRepository.findOne({ where: { id } })
    if (!conversation) throw BusinessException.notFound('助手会话', id)
    return conversation
  }

  /** 状态显示回答中时，以当前 attempt 对应的队列任务是否还在排队或执行来判断 */
  private async runtimeOf(message: AssistantMessageEntity): Promise<MessageRuntime> {
    if (message.status !== AssistantMessageStatus.RUNNING) return IDLE_RUNTIME
    const state = await this.assistantQueue.getJobState(
      assistantReplyJobId(message.id, message.attempt),
    )
    const running = isLiveJobState(state)
    return { running, interrupted: !running }
  }
}
