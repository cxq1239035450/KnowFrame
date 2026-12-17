/**
 * @file 首页助手回答执行服务
 * @description 执行 assistant 队列中的回答任务：读取会话作用范围、当前问题与之前的对话；若用户整句回复“确认执行”/“取消”且上一条回答有待确认单，不调用模型直接处理：取消全部，或在恰好一张且不是对外发布的单时确认执行；有多张或是发布成片时不执行，回复固定文字提示用户点击卡片确认；否则首页会话并行读取首页看板、只读操作快照并检索知识库，视频生成任务的创作助手会话改为读取本任务的草稿、图片、审核摘要与最近几份修改提案的处理结果并检索知识库，新建脚本会话改为读取会话保存的脚本要点并检索知识库（检索失败时不带知识库资料继续回答），工具集按作用范围限定，按 ASSISTANT_DRIVER 选择 agent（结构化多步循环）或 llm（原生 Function Calling）驱动多步工具循环，每步持久化工具轨迹，最后规范化回答（新回答只保留跳转建议；同一回答多次提案时只保留最后一份）并条件回写 completed，登记了新提案时让会话中之前未处理的提案失效。只处理状态与 attempt 都与任务数据一致的回答，过期任务与已删除会话的任务直接跳过；失败时把回答标记为 failed 并记录原因，再把错误抛给队列。
 */
import { Inject, Injectable, Logger, Optional } from '@nestjs/common'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { LessThan, Repository } from 'typeorm'
import {
  ASSISTANT_REPLY_MAX_CHARS,
  type AssistantNavigateAction,
  AssistantConversationScope,
  AssistantSystemEngine,
  type AssistantToolCall,
  AssistantToolCallStatus,
  AssistantToolDecision,
  AssistantMessageRole,
  AssistantMessageStatus,
  canConfirmTicketsByText,
  type KnowledgeSearchHit,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { LLM_PORT, type LlmChatMessage, type LlmPort } from '@integrations/llm/llm.port'
import { KnowledgeSearchService } from '@modules/knowledge/search/knowledge-search.service'
import { VideoDraftAssistantService } from '@modules/video/studio/video-draft-assistant.service'
import { toErrorMessage } from '@utils/queue-job.util'
import {
  type AssistantActionSnapshot,
  DashboardService,
  EMPTY_ASSISTANT_SNAPSHOT,
} from '../dashboard/dashboard.service'
import { AssistantConversationEntity } from '../entities/assistant-conversation.entity'
import { AssistantMessageEntity } from '../entities/assistant-message.entity'
import {
  ASSISTANT_HISTORY_LIMIT,
  ASSISTANT_HISTORY_MESSAGE_MAX_CHARS,
  ASSISTANT_KNOWLEDGE_TOP_K,
} from '../home.constants'
import {
  type AssistantToolScope,
  GLOBAL_TOOL_SCOPE,
  HomeToolRegistry,
} from '../tools/home-tool.registry'
import { normalizeNavigateActions } from './assistant-normalize'
import {
  type AssistantHistoryMessage,
  buildAssistantContext,
  truncateText,
} from './assistant-prompt'
import {
  AssistantProposalService,
  describeProposalOutcomes,
  isOpenProposal,
  supersedeWithinReply,
} from './assistant-proposal.service'
import {
  AssistantToolConfirmService,
  isPendingTicket,
  parseToolDecisionCommand,
} from './assistant-tool-confirm.service'
import { runAgentToolLoop, runLlmToolLoop, type ToolLoopResult } from './assistant-tool-loop'
import type { AssistantReplyJobData, AssistantReplyJobResult } from './assistant.jobs'
import { parseVideoBrief, toStoredToolCalls } from './assistant.mapper'
import { buildVideoBriefContext } from './video-brief-prompt'
import { buildVideoDraftContext } from './video-draft-prompt'

/** 知识检索请求的查询长度上限 */
const SEARCH_QUERY_MAX_CHARS = 1000

/** 直接处理待确认单（不调用模型）时记录的引擎 */
export const TOOL_CONFIRM_ENGINE = AssistantSystemEngine.TOOL_CONFIRM

interface ReplyOutcome {
  reply: string
  actions: AssistantNavigateAction[]
  toolCalls: AssistantToolCall[]
  engine: string
  durationMs: number
}

/** 模型只调用了工具没有给出文字时，用工具轨迹兜底，避免整条回答失败 */
function fallbackReply(calls: readonly AssistantToolCall[]): string {
  const pending = calls.filter(isPendingTicket)
  const howTo = canConfirmTicketsByText(pending)
    ? '点击卡片上的“确认执行”或回复“确认执行”'
    : '逐张点击卡片上的“确认执行”'
  return [
    `已完成 ${calls.length} 个工具调用，详见上方工具轨迹。`,
    ...(pending.length > 0 ? [`其中 ${pending.length} 项需要你确认：${howTo}。`] : []),
  ].join('')
}

/** 文字回复不能确认这些单时的固定说明（不执行任何单） */
export function describeClickRequired(tickets: readonly AssistantToolCall[]): string {
  const [only] = tickets
  if (tickets.length === 1 && only) {
    return `「${only.title}」会对外公开发布且无法撤回，不能通过文字回复确认，本次没有执行。请在上一条回答的卡片上核对后点击“确认执行”；回复“取消”可以放弃。`
  }
  return [
    `上一条回答中有 ${tickets.length} 张待确认单，为避免一句话同时执行多项操作，文字回复不会执行，本次没有执行任何操作。请在卡片上逐张核对后点击“确认执行”；回复“取消”可以全部放弃：`,
    ...tickets.map(item => `- ${item.title}`),
  ].join('\n')
}

function describeDecisions(
  decision: AssistantToolDecision,
  results: readonly AssistantToolCall[],
): string {
  if (decision === AssistantToolDecision.CANCEL) {
    return [
      `已取消 ${results.length} 项待确认操作：`,
      ...results.map(item => `- ${item.title}`),
    ].join('\n')
  }
  const failed = results.filter(item => item.status === AssistantToolCallStatus.FAILED).length
  return [
    `已按你的确认处理 ${results.length} 项待确认操作${failed > 0 ? `（${failed} 项失败，可在卡片上重新确认）` : ''}：`,
    ...results.map(item => `- ${item.title}：${item.resultSummary ?? '已确认'}`),
  ].join('\n')
}

@Injectable()
export class AssistantReplyService {
  private readonly logger = new Logger(AssistantReplyService.name)
  private readonly timeoutMs: number
  private readonly driver: Env['ASSISTANT_DRIVER']
  private readonly llmProvider: Env['LLM_PROVIDER']
  private readonly llmEngine: string

  constructor(
    @InjectRepository(AssistantMessageEntity)
    private readonly messageRepository: Repository<AssistantMessageEntity>,
    @InjectRepository(AssistantConversationEntity)
    private readonly conversationRepository: Repository<AssistantConversationEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(LLM_PORT) private readonly llm: LlmPort,
    private readonly dashboardService: DashboardService,
    private readonly knowledgeSearch: KnowledgeSearchService,
    private readonly registry: HomeToolRegistry,
    private readonly toolConfirm: AssistantToolConfirmService,
    private readonly drafts: VideoDraftAssistantService,
    private readonly proposals: AssistantProposalService,
    config: ConfigService<Env, true>,
    @Optional() private readonly trace?: AgentTraceService,
  ) {
    this.llmProvider = config.get('LLM_PROVIDER', { infer: true })
    this.llmEngine =
      this.llmProvider === 'mock'
        ? 'mock'
        : (config.get('LLM_CHAT_MODEL', { infer: true }) ?? 'unknown')
    this.timeoutMs = config.get('ASSISTANT_REPLY_TIMEOUT_MS', { infer: true })
    this.driver = config.get('ASSISTANT_DRIVER', { infer: true }) ?? 'agent'
  }

  async run(data: AssistantReplyJobData, jobId: string): Promise<AssistantReplyJobResult> {
    const { messageId, attempt } = data
    const message = await this.messageRepository.findOne({ where: { id: messageId } })
    if (
      message?.role !== AssistantMessageRole.ASSISTANT ||
      message.status !== AssistantMessageStatus.RUNNING ||
      message.attempt !== attempt
    ) {
      this.logger.warn({
        msg: '跳过过期的助手回答任务',
        messageId,
        attempt,
        currentAttempt: message?.attempt,
        currentStatus: message?.status,
      })
      return { messageId, skipped: true }
    }

    try {
      const scope = await this.scopeOf(message.conversationId)
      const earlier = await this.messageRepository.find({
        where: {
          conversationId: message.conversationId,
          status: AssistantMessageStatus.COMPLETED,
          createdAt: LessThan(message.createdAt),
        },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: ASSISTANT_HISTORY_LIMIT + 1,
      })
      const [question, ...before] = earlier
      if (question?.role !== AssistantMessageRole.USER) throw new Error('找不到要回答的问题')
      const previous = before.find(item => item.role === AssistantMessageRole.ASSISTANT)
      const pendingTickets = previous?.toolCalls.filter(isPendingTicket) ?? []

      const decision = parseToolDecisionCommand(question.content)
      const outcome =
        decision && previous && pendingTickets.length > 0
          ? await this.decideTickets(previous.id, decision)
          : await this.answer({
              message,
              jobId,
              scope,
              question: question.content,
              history: before.reverse(),
              pendingTickets,
            })

      const update = await this.messageRepository.update(
        { id: messageId, status: AssistantMessageStatus.RUNNING, attempt },
        {
          status: AssistantMessageStatus.COMPLETED,
          content: outcome.reply,
          actions: outcome.actions,
          toolCalls: toStoredToolCalls(outcome.toolCalls),
          toolCallsRevision: message.toolCallsRevision + 1,
          engine: outcome.engine,
          error: null,
        },
      )
      if (update.affected) {
        await this.conversationRepository.update(
          { id: message.conversationId },
          { lastMessageAt: new Date() },
        )
        if (outcome.toolCalls.some(isOpenProposal))
          await this.supersedeEarlier(message.conversationId, messageId)
      }
      this.logger.log({
        msg: '助手回答完成',
        messageId,
        conversationId: message.conversationId,
        scope: scope.kind,
        attempt,
        driver: this.driver,
        engine: outcome.engine,
        actionCount: outcome.actions.length,
        toolCallCount: outcome.toolCalls.length,
        durationMs: outcome.durationMs,
        applied: Boolean(update.affected),
      })
      return { messageId, skipped: false }
    } catch (error) {
      await this.markFailed(messageId, attempt, error)
      throw error
    }
  }

  /** 用户回复“确认执行”/“取消”：处理上一条回答中的待确认单，不调用模型 */
  private async decideTickets(
    previousId: string,
    decision: AssistantToolDecision,
  ): Promise<ReplyOutcome> {
    const startedAt = Date.now()
    const outcome = await this.toolConfirm.decideByText(previousId, decision)
    return {
      reply:
        outcome.kind === 'click-required'
          ? describeClickRequired(outcome.tickets)
          : describeDecisions(decision, outcome.results),
      actions: [],
      toolCalls: [],
      engine: TOOL_CONFIRM_ENGINE,
      durationMs: Date.now() - startedAt,
    }
  }

  private async answer(input: {
    message: AssistantMessageEntity
    jobId: string
    scope: AssistantToolScope
    question: string
    /** 由旧到新 */
    history: readonly AssistantMessageEntity[]
    pendingTickets: readonly AssistantToolCall[]
  }): Promise<ReplyOutcome> {
    const { message, scope } = input
    const historyItems = input.history.map(item => ({ role: item.role, content: item.content }))
    const history = this.driver === 'llm' ? [] : historyItems
    const context =
      scope.kind === AssistantConversationScope.VIDEO_GENERATION
        ? await this.videoDraftContext(
            scope.generationId,
            input.question,
            message,
            history,
            describeProposalOutcomes(input.history),
          )
        : scope.kind === AssistantConversationScope.VIDEO_BRIEF
          ? await this.videoBriefContext(scope.conversationId, input.question, message, history)
          : await this.globalContext(input.question, message, history, input.pendingTickets)
    const registry = this.registry.forScope(scope)
    const loopInput = {
      messageId: message.id,
      jobId: input.jobId,
      context,
      question: input.question,
      timeoutMs: this.timeoutMs,
      onStep: (calls: AssistantToolCall[]) => this.saveProgress(message, calls),
    }
    const result: ToolLoopResult =
      this.driver === 'llm'
        ? await runLlmToolLoop(
            {
              llm: this.llm,
              registry,
              trace: this.trace,
              provider: this.llmProvider,
              engine: this.llmEngine,
            },
            {
              ...loopInput,
              history: historyItems.map((item): LlmChatMessage => ({
                role: item.role === AssistantMessageRole.USER ? 'user' : 'assistant',
                content: truncateText(item.content, ASSISTANT_HISTORY_MESSAGE_MAX_CHARS),
              })),
            },
          )
        : await runAgentToolLoop({ agent: this.agent, registry }, loopInput)

    const text = Array.from(result.reply.trim()).slice(0, ASSISTANT_REPLY_MAX_CHARS).join('')
    const reply = text || (result.toolCalls.length > 0 ? fallbackReply(result.toolCalls) : '')
    if (!reply) throw new Error('Agent 返回了空回答')
    return {
      reply,
      // 创作助手与新建脚本都在页面内打开，不需要页面跳转
      actions:
        scope.kind === AssistantConversationScope.GLOBAL
          ? normalizeNavigateActions(result.rawActions)
          : [],
      toolCalls: supersedeWithinReply(result.toolCalls),
      engine: result.engine,
      durationMs: result.durationMs,
    }
  }

  private async scopeOf(conversationId: string): Promise<AssistantToolScope> {
    const conversation = await this.conversationRepository.findOne({
      where: { id: conversationId },
    })
    if (
      conversation?.scopeKind === AssistantConversationScope.VIDEO_GENERATION &&
      conversation.scopeId
    ) {
      return {
        kind: AssistantConversationScope.VIDEO_GENERATION,
        generationId: conversation.scopeId,
      }
    }
    if (conversation?.scopeKind === AssistantConversationScope.VIDEO_BRIEF)
      return { kind: AssistantConversationScope.VIDEO_BRIEF, conversationId: conversation.id }
    return GLOBAL_TOOL_SCOPE
  }

  private async globalContext(
    question: string,
    message: AssistantMessageEntity,
    history: AssistantHistoryMessage[],
    pendingTickets: readonly AssistantToolCall[],
  ): Promise<string> {
    const [dashboard, snapshot, knowledge] = await Promise.all([
      this.dashboardService.get(message.timeZone),
      this.loadSnapshot(message.id),
      this.searchKnowledge(question, message.id),
    ])
    return buildAssistantContext({
      history,
      dashboard,
      snapshot,
      knowledge,
      pendingTickets,
      now: new Date(),
      timeZone: message.timeZone,
    })
  }

  /** 创作助手：不读取首页看板与操作快照，改为本任务的草稿、图片与审核摘要 */
  private async videoDraftContext(
    generationId: string,
    question: string,
    message: AssistantMessageEntity,
    history: AssistantHistoryMessage[],
    proposals: string[],
  ): Promise<string> {
    const [draft, knowledge] = await Promise.all([
      this.drafts.context(generationId),
      this.searchKnowledge(question, message.id),
    ])
    return buildVideoDraftContext({
      draft,
      history,
      proposals,
      knowledge,
      now: new Date(),
      timeZone: message.timeZone,
    })
  }

  /** 新建脚本：不读取首页看板与操作快照，改为会话保存的脚本要点 */
  private async videoBriefContext(
    conversationId: string,
    question: string,
    message: AssistantMessageEntity,
    history: AssistantHistoryMessage[],
  ): Promise<string> {
    const [conversation, knowledge] = await Promise.all([
      this.conversationRepository.findOne({ where: { id: conversationId } }),
      this.searchKnowledge(question, message.id),
    ])
    return buildVideoBriefContext({
      brief: parseVideoBrief(conversation?.brief),
      history,
      knowledge,
      now: new Date(),
      timeZone: message.timeZone,
    })
  }

  /** 回答已经完成，旧提案失效标记失败只记日志，不能把回答判为失败 */
  private async supersedeEarlier(conversationId: string, messageId: string): Promise<void> {
    try {
      await this.proposals.supersedeEarlier(conversationId, messageId)
    } catch (error) {
      this.logger.warn({ msg: '旧提案失效标记失败', messageId, reason: toErrorMessage(error) })
    }
  }

  /** 每步工具调用后保存轨迹，回答失败时仍能看到已执行的操作 */
  private async saveProgress(
    message: AssistantMessageEntity,
    calls: AssistantToolCall[],
  ): Promise<void> {
    await this.messageRepository.update(
      { id: message.id, status: AssistantMessageStatus.RUNNING, attempt: message.attempt },
      { toolCalls: toStoredToolCalls(calls) },
    )
  }

  /** 读取可执行上下文快照；兼容测试替身未实现该方法或读取失败的情况 */
  private async loadSnapshot(messageId: string): Promise<AssistantActionSnapshot> {
    if (typeof this.dashboardService.getAssistantSnapshot !== 'function') {
      return EMPTY_ASSISTANT_SNAPSHOT
    }
    try {
      return await this.dashboardService.getAssistantSnapshot()
    } catch (error) {
      this.logger.warn({ msg: '助手读取可执行快照失败', messageId, reason: toErrorMessage(error) })
      return EMPTY_ASSISTANT_SNAPSHOT
    }
  }

  /** 检索失败不影响回答，只是缺少知识库依据 */
  private async searchKnowledge(
    question: string,
    messageId: string,
  ): Promise<KnowledgeSearchHit[] | null> {
    try {
      return await this.knowledgeSearch.search({
        query: Array.from(question).slice(0, SEARCH_QUERY_MAX_CHARS).join(''),
        topK: ASSISTANT_KNOWLEDGE_TOP_K,
      })
    } catch (error) {
      this.logger.warn({ msg: '助手检索知识库失败', messageId, reason: toErrorMessage(error) })
      return null
    }
  }

  private async markFailed(messageId: string, attempt: number, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '助手回答失败', messageId, attempt, reason: message })
    try {
      await this.messageRepository.update(
        { id: messageId, status: AssistantMessageStatus.RUNNING, attempt },
        { status: AssistantMessageStatus.FAILED, error: message },
      )
    } catch (bookkeeping) {
      // 原始错误对排查更有用，记录状态失败只写日志
      this.logger.error({
        msg: '记录助手回答失败状态时出错',
        messageId,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
