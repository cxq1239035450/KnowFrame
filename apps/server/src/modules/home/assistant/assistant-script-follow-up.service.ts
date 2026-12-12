/**
 * @file 首页助手脚本跟进服务
 * @description 订阅 video.script.settled，在原会话说明失败原因或引导用户完成生成前审核。当前版本已审核才附渲染待确认单。按脚本工具调用 id 去重，跟进失败不影响视频流程。
 */
import { Injectable, Logger } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { Raw, Repository } from 'typeorm'
import {
  AppSection,
  type AssistantNavigateAction,
  AssistantActionType,
  AssistantSystemEngine,
  type AssistantToolCall,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantMessageRole,
  AssistantMessageStatus,
  SCORECARD_VERDICT_LABELS,
  type VideoGeneration,
} from '@knowframe/shared'
import { VideoGenerationService } from '@modules/video/studio/video-generation.service'
import { VideoEvent, type VideoScriptSettledEvent } from '@modules/video/video.events'
import { isUniqueViolation } from '@utils/db-error.util'
import { sha256 } from '@utils/hash.util'
import { toErrorMessage } from '@utils/queue-job.util'
import { AssistantConversationEntity } from '../entities/assistant-conversation.entity'
import { AssistantMessageEntity } from '../entities/assistant-message.entity'
import { HomeToolRegistry } from '../tools/home-tool.registry'
import { PRODUCTION_REVIEW_GUIDE } from '../tools/video.tools'
import { toStoredToolCalls } from './assistant.mapper'

/** 跟进消息记录的引擎 */
export const SCRIPT_FOLLOW_UP_ENGINE = AssistantSystemEngine.SCRIPT_FOLLOW_UP

const SCRIPT_TOOLS = new Set<string>([
  AssistantToolName.CREATE_VIDEO_SCRIPT,
  AssistantToolName.REVISE_VIDEO_SCRIPT,
])

/** 只看最近几条指向该任务的回答，最新的创建或改写调用才需要跟进 */
const SOURCE_SCAN_LIMIT = 5
const ERROR_MAX_CHARS = 300

const OPEN_STUDIO: AssistantNavigateAction = {
  type: AssistantActionType.NAVIGATE,
  section: AppSection.VIDEO_STUDIO,
  label: '打开视频工作室',
}

/** 由创建或改写脚本的调用 id 派生确定性的 UUID（版本 5 格式），作为跟进消息 id */
export function followUpMessageId(sourceCallId: string): string {
  const hex = sha256(`script-follow-up:${sourceCallId}`)
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16)
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}

const labelOf = (generation: VideoGeneration): string =>
  generation.title ? `「${generation.title}」` : `生成任务 ${generation.id.slice(0, 8)} `

function reviewNote(generation: VideoGeneration): string {
  const scorecard = generation.scriptReview.scorecard
  return scorecard
    ? `，Bot 脚本校验 ${scorecard.score} 分（${SCORECARD_VERDICT_LABELS[scorecard.verdict]}）`
    : '（暂无 Bot 脚本校验结果）'
}

export function renderFollowUpText(generation: VideoGeneration): string {
  return [
    `${labelOf(generation)}的视频脚本已经写好${reviewNote(generation)}。`,
    '确认后才会开始渲染，完成后可以在视频工作室预览成片。',
    '点击卡片上的“确认执行”或直接回复“确认执行”即可开始渲染；不需要渲染的话回复“取消”。',
  ].join('\n')
}

export function failureFollowUpText(generation: VideoGeneration, error: string): string {
  const reason = Array.from(error).slice(0, ERROR_MAX_CHARS).join('')
  return [
    `${labelOf(generation)}的视频脚本生成失败：${reason}`,
    '可以打开视频工作室重新生成脚本，或者告诉我修改要求后重新创建。',
  ].join('\n')
}

interface FollowUpSource {
  message: AssistantMessageEntity
  call: AssistantToolCall
}

@Injectable()
export class AssistantScriptFollowUpService {
  private readonly logger = new Logger(AssistantScriptFollowUpService.name)

  constructor(
    @InjectRepository(AssistantMessageEntity)
    private readonly messageRepository: Repository<AssistantMessageEntity>,
    @InjectRepository(AssistantConversationEntity)
    private readonly conversationRepository: Repository<AssistantConversationEntity>,
    private readonly generations: VideoGenerationService,
    private readonly registry: HomeToolRegistry,
  ) {}

  @OnEvent(VideoEvent.SCRIPT_SETTLED)
  async onScriptSettled(event: VideoScriptSettledEvent): Promise<void> {
    try {
      await this.followUp(event)
    } catch (error) {
      this.logger.error({
        msg: '对话跟进脚本结果失败',
        generationId: event.generationId,
        reason: toErrorMessage(error),
      })
    }
  }

  /** 追加跟进消息时返回消息 id；不需要跟进或已跟进过时返回 null */
  async followUp(event: VideoScriptSettledEvent): Promise<string | null> {
    const source = await this.findSource(event.generationId)
    if (!source) return null
    const id = followUpMessageId(source.call.id)
    if (await this.messageRepository.findOne({ where: { id } })) return null

    const generation = await this.generations.get(event.generationId)
    let content: string
    let toolCalls: AssistantToolCall[] = []
    if (event.error !== null) {
      content = failureFollowUpText(generation, event.error)
    } else if (generation.running || !generation.script || !generation.videoPrompt) {
      return null
    } else if (generation.productionReviewCurrent !== true) {
      content = [
        `${labelOf(generation)}的视频脚本已经写好，尚未开始渲染。`,
        PRODUCTION_REVIEW_GUIDE,
      ].join('\n')
    } else {
      const { call } = await this.registry.invoke({
        id: `${id}-render`,
        name: AssistantToolName.RENDER_VIDEO_GENERATION,
        rawArgs: { id: generation.id },
      })
      if (call?.status !== AssistantToolCallStatus.PENDING_CONFIRMATION) {
        this.logger.warn({
          msg: '脚本已落定但暂不能生成渲染待确认单，跳过跟进',
          generationId: generation.id,
          reason: call?.resultSummary,
        })
        return null
      }
      content = renderFollowUpText(generation)
      toolCalls = [call]
    }

    try {
      await this.messageRepository.insert(
        this.messageRepository.create({
          id,
          conversationId: source.message.conversationId,
          role: AssistantMessageRole.ASSISTANT,
          content,
          status: AssistantMessageStatus.COMPLETED,
          error: null,
          engine: SCRIPT_FOLLOW_UP_ENGINE,
          actions: [OPEN_STUDIO],
          toolCalls: toStoredToolCalls(toolCalls),
          toolCallsRevision: 0,
          timeZone: source.message.timeZone,
          attempt: 0,
          createdAt: new Date(),
        }),
      )
    } catch (error) {
      if (isUniqueViolation(error)) return null
      throw error
    }
    await this.conversationRepository.update(
      { id: source.message.conversationId },
      { lastMessageAt: new Date() },
    )
    this.logger.log({
      msg: '已在对话中跟进脚本结果',
      generationId: generation.id,
      conversationId: source.message.conversationId,
      messageId: id,
      sourceCallId: source.call.id,
      outcome:
        event.error !== null ? 'failed' : toolCalls.length ? 'render-ticket' : 'review-required',
    })
    return id
  }

  /** 最近一条指向该任务的回答中，最后一次已执行的创建或改写脚本调用 */
  private async findSource(generationId: string): Promise<FollowUpSource | null> {
    const messages = await this.messageRepository.find({
      where: {
        role: AssistantMessageRole.ASSISTANT,
        status: AssistantMessageStatus.COMPLETED,
        // 只是数据库侧预筛选，下面仍逐条核对工具名与状态
        toolCalls: Raw(column => `${column} @> CAST(:pattern AS jsonb)`, {
          pattern: JSON.stringify([{ targetRefId: generationId }]),
        }),
      },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: SOURCE_SCAN_LIMIT,
    })
    for (const message of messages) {
      const call = [...message.toolCalls]
        .reverse()
        .find(
          item =>
            SCRIPT_TOOLS.has(item.toolName) &&
            item.status === AssistantToolCallStatus.EXECUTED &&
            item.targetRefId === generationId,
        )
      if (call) return { message, call }
    }
    return null
  }
}
