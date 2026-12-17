/**
 * @file 首页对话工具注册表
 * @description 汇总 34 个对话工具，按会话作用范围提供给模型的工具定义（首页会话 24 个；视频生成任务的创作助手会话只有 6 个视频草稿只读工具、草稿修改提案与知识库检索，任务 id 取自会话；新建脚本会话只有查看创建选项、整理脚本要点、提出创意方向、知识库检索、受众画像与爆款内容列表，会话 id 取自作用范围；调用范围外的工具直接拒绝；入参 JSON Schema 由 shared 中的 Zod schema 生成），并按风险分级调用：先用工具入参 schema 校验模型给出的参数，read 与 L1 直接执行，proposal 预演后把草稿修改提案登记在调用记录上（状态 proposed，不写入草稿；脚本要点与创意方向不带提案，直接写入要点卡片，记录为 executed），L2 只做预检并登记为待确认单（带风险提示），由用户确认后再通过 executeConfirmed 执行。业务异常、参数错误统一转换为给模型看的可读错误与 failed 记录，不向外抛出。只调用各业务模块导出的服务。
 */
import { Injectable } from '@nestjs/common'
import { z, ZodError } from 'zod'
import {
  ASSISTANT_SCOPE_TOOLS,
  ASSISTANT_TOOL_ARGS_SCHEMAS,
  ASSISTANT_TOOL_LABELS,
  ASSISTANT_TOOL_SECTIONS,
  ASSISTANT_TOOL_SUMMARY_MAX_CHARS,
  ASSISTANT_TOOL_TIERS,
  ASSISTANT_TOOL_TITLE_MAX_CHARS,
  type AssistantToolCall,
  AssistantConversationScope,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantToolTier,
  type VideoDraftProposal,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import type { LlmToolDefinition } from '@integrations/llm/llm.port'
import { IntelCollectionService } from '@modules/intel/collections/intel-collection.service'
import { IntelService } from '@modules/intel/intel.service'
import { AudiencePersonaService } from '@modules/intel/personas/audience-persona.service'
import { SocialVideoService } from '@modules/intel/social/social-video.service'
import { IntelTopicService } from '@modules/intel/topics/intel-topic.service'
import { KnowledgeCandidateReviewService } from '@modules/knowledge/candidates/knowledge-candidate-review.service'
import { KnowledgeSearchService } from '@modules/knowledge/search/knowledge-search.service'
import { VideoPublicationService } from '@modules/video/publish/video-publication.service'
import { VideoBriefOptionsService } from '@modules/video/studio/video-brief-options.service'
import { VideoDraftAssistantService } from '@modules/video/studio/video-draft-assistant.service'
import { VideoGenerationService } from '@modules/video/studio/video-generation.service'
import { toErrorMessage } from '@utils/queue-job.util'
import { AssistantVideoBriefService } from '../assistant/video-brief.service'
import type {
  HomeToolContext,
  HomeToolDefinition,
  HomeToolMap,
  HomeToolOutcome,
} from './home-tool.types'
import { createIntelTools } from './intel.tools'
import { createKnowledgeTools } from './knowledge.tools'
import { serializeToolResult } from './tool-result'
import { createVideoBriefTools } from './video-brief.tools'
import { createVideoDraftTools } from './video-draft.tools'
import { createVideoTools } from './video.tools'

/** 模型请求调用的一个工具 */
export interface ToolInvocation {
  /** `<messageId>-step-<步数>-<序号>` */
  id: string
  name: string
  /** 模型给出的原始参数：JSON 文本或已解析的对象 */
  rawArgs: unknown
}

export interface ToolInvocationResult {
  /** 未知工具名时为 null（不记录轨迹，只把错误告诉模型） */
  call: AssistantToolCall | null
  /** 回传给模型的工具结果 */
  content: string
}

/** 会话作用范围：首页会话、某个视频生成任务的创作助手会话，或新建脚本会话 */
export type AssistantToolScope =
  | { kind: typeof AssistantConversationScope.GLOBAL }
  | { kind: typeof AssistantConversationScope.VIDEO_GENERATION; generationId: string }
  | { kind: typeof AssistantConversationScope.VIDEO_BRIEF; conversationId: string }

export const GLOBAL_TOOL_SCOPE: AssistantToolScope = { kind: AssistantConversationScope.GLOBAL }

/** 绑定了作用范围的工具集，供工具循环使用 */
export interface ScopedToolRegistry {
  definitions(): LlmToolDefinition[]
  invoke(input: ToolInvocation): Promise<ToolInvocationResult>
}

const TOOL_NAMES = new Set<string>(Object.values(AssistantToolName))

export const isAssistantToolName = (name: string): name is AssistantToolName => TOOL_NAMES.has(name)

const truncate = (text: string, max: number): string => {
  const chars = Array.from(text)
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function toToolErrorMessage(error: unknown): string {
  if (error instanceof ZodError) return `参数不合法：${z.prettifyError(error)}`
  if (error instanceof BusinessException) return error.message
  return toErrorMessage(error)
}

/** 模型可能给 JSON 文本、对象或空值；空值视为没有参数 */
function decodeArgs(raw: unknown): Record<string, unknown> {
  if (raw === null || raw === undefined || raw === '') return {}
  if (typeof raw === 'string') {
    const decoded: unknown = JSON.parse(raw)
    if (!isRecord(decoded)) throw new Error('参数必须是 JSON 对象')
    return decoded
  }
  if (!isRecord(raw)) throw new Error('参数必须是 JSON 对象')
  return raw
}

const errorContent = (message: string): string => JSON.stringify({ error: message })

@Injectable()
export class HomeToolRegistry {
  private readonly tools: HomeToolMap
  private readonly cachedDefinitions = new Map<AssistantConversationScope, LlmToolDefinition[]>()

  constructor(
    topics: IntelTopicService,
    items: IntelService,
    socialVideos: SocialVideoService,
    personas: AudiencePersonaService,
    collections: IntelCollectionService,
    search: KnowledgeSearchService,
    candidates: KnowledgeCandidateReviewService,
    generations: VideoGenerationService,
    publications: VideoPublicationService,
    drafts: VideoDraftAssistantService,
    briefOptions: VideoBriefOptionsService,
    briefs: AssistantVideoBriefService,
  ) {
    this.tools = {
      ...createIntelTools({ topics, items, socialVideos, personas, collections }),
      ...createKnowledgeTools({ search, candidates }),
      ...createVideoTools({ generations, publications }),
      ...createVideoDraftTools({ drafts }),
      ...createVideoBriefTools({ briefs, options: briefOptions, topics }),
    }
  }

  /** 绑定作用范围：只提供该范围可用的工具，视频草稿工具固定查询该任务 */
  forScope(scope: AssistantToolScope): ScopedToolRegistry {
    return {
      definitions: () => this.definitions(scope),
      invoke: input => this.invoke(input, scope),
    }
  }

  /** 提供给模型的工具定义，顺序与 ASSISTANT_SCOPE_TOOLS 一致 */
  definitions(scope: AssistantToolScope = GLOBAL_TOOL_SCOPE): LlmToolDefinition[] {
    const cached = this.cachedDefinitions.get(scope.kind)
    if (cached) return cached
    const definitions = ASSISTANT_SCOPE_TOOLS[scope.kind].map(name => ({
      name,
      description: `［${ASSISTANT_TOOL_TIERS[name]}］${ASSISTANT_TOOL_LABELS[name]}：${this.tools[name].description}`,
      parameters: z.toJSONSchema(ASSISTANT_TOOL_ARGS_SCHEMAS[name], { io: 'input' }) as Record<
        string,
        unknown
      >,
    }))
    this.cachedDefinitions.set(scope.kind, definitions)
    return definitions
  }

  /** 按风险分级调用一个工具：read / L1 直接执行，L2 预检后登记待确认单；不属于当前作用范围的工具不执行 */
  async invoke(
    input: ToolInvocation,
    scope: AssistantToolScope = GLOBAL_TOOL_SCOPE,
  ): Promise<ToolInvocationResult> {
    if (!isAssistantToolName(input.name)) {
      return { call: null, content: errorContent(`没有名为 ${input.name} 的工具`) }
    }
    if (!ASSISTANT_SCOPE_TOOLS[scope.kind].includes(input.name)) {
      return { call: null, content: errorContent(`当前会话不能使用工具 ${input.name}`) }
    }
    const name = input.name
    const context: HomeToolContext =
      scope.kind === AssistantConversationScope.VIDEO_GENERATION
        ? { generationId: scope.generationId }
        : scope.kind === AssistantConversationScope.VIDEO_BRIEF
          ? { conversationId: scope.conversationId }
          : {}
    let raw: Record<string, unknown> = {}
    let args: Record<string, unknown>
    try {
      raw = decodeArgs(input.rawArgs)
      args = ASSISTANT_TOOL_ARGS_SCHEMAS[name].parse(raw) as Record<string, unknown>
    } catch (error) {
      const message = toToolErrorMessage(error)
      return {
        call: this.record(name, input.id, raw, AssistantToolCallStatus.FAILED, {
          resultSummary: message,
        }),
        content: errorContent(message),
      }
    }

    if (ASSISTANT_TOOL_TIERS[name] === AssistantToolTier.L2)
      return this.register(name, input.id, args)

    try {
      const outcome = await this.definitionOf(name).execute(args as never, context)
      const proposed =
        ASSISTANT_TOOL_TIERS[name] === AssistantToolTier.PROPOSAL && outcome.proposal !== undefined
      return {
        call: this.record(
          name,
          input.id,
          args,
          proposed ? AssistantToolCallStatus.PROPOSED : AssistantToolCallStatus.EXECUTED,
          {
            resultSummary: outcome.summary,
            targetRefId: this.targetOf(outcome, args),
            executedAt: new Date().toISOString(),
            proposal: proposed ? outcome.proposal : undefined,
          },
        ),
        content: serializeToolResult(outcome.result, outcome.budget),
      }
    } catch (error) {
      const message = toToolErrorMessage(error)
      return {
        call: this.record(name, input.id, args, AssistantToolCallStatus.FAILED, {
          resultSummary: message,
          executedAt: new Date().toISOString(),
        }),
        content: errorContent(message),
      }
    }
  }

  /** 执行用户已确认的 L2 待确认单，返回更新后的记录（成功为 confirmed，失败为 failed，可再次确认） */
  async executeConfirmed(call: AssistantToolCall): Promise<AssistantToolCall> {
    const executedAt = new Date().toISOString()
    try {
      const args = ASSISTANT_TOOL_ARGS_SCHEMAS[call.toolName].parse(call.args) as Record<
        string,
        unknown
      >
      const outcome = await this.definitionOf(call.toolName).execute(args as never, {})
      return {
        ...call,
        status: AssistantToolCallStatus.CONFIRMED,
        resultSummary: truncate(outcome.summary, ASSISTANT_TOOL_SUMMARY_MAX_CHARS),
        targetRefId: this.targetOf(outcome, args) ?? call.targetRefId,
        executedAt,
      }
    } catch (error) {
      return {
        ...call,
        status: AssistantToolCallStatus.FAILED,
        resultSummary: truncate(
          `执行失败：${toToolErrorMessage(error)}`,
          ASSISTANT_TOOL_SUMMARY_MAX_CHARS,
        ),
        executedAt,
      }
    }
  }

  private async register(
    name: AssistantToolName,
    id: string,
    args: Record<string, unknown>,
  ): Promise<ToolInvocationResult> {
    try {
      const preview = (await this.definitionOf(name).preview?.(args as never)) ?? { warning: null }
      const call = this.record(name, id, args, AssistantToolCallStatus.PENDING_CONFIRMATION, {
        title: preview.title,
        warning: preview.warning,
        targetRefId: preview.targetRefId ?? this.targetOf({}, args),
      })
      return {
        call,
        content: JSON.stringify({
          status: AssistantToolCallStatus.PENDING_CONFIRMATION,
          message:
            '已生成待确认单，必须由用户点击卡片上的“确认执行”后才会执行（只有本轮恰好一张待确认单且不是发布成片时，用户也可以回复“确认执行”）。不要重复调用，也不要声称已经执行。',
          title: call.title,
          warning: call.warning,
        }),
      }
    } catch (error) {
      const message = toToolErrorMessage(error)
      return {
        call: this.record(name, id, args, AssistantToolCallStatus.FAILED, {
          resultSummary: `无法生成待确认单：${message}`,
        }),
        content: errorContent(message),
      }
    }
  }

  private definitionOf(name: AssistantToolName): HomeToolDefinition {
    return this.tools[name] as unknown as HomeToolDefinition
  }

  private targetOf(
    outcome: Pick<HomeToolOutcome, 'targetRefId'>,
    args: Record<string, unknown>,
  ): string | null {
    if (outcome.targetRefId !== undefined) return outcome.targetRefId
    return typeof args.id === 'string' ? args.id : null
  }

  private record(
    name: AssistantToolName,
    id: string,
    args: Record<string, unknown>,
    status: AssistantToolCallStatus,
    patch: {
      title?: string
      resultSummary?: string
      warning?: string | null
      targetRefId?: string | null
      executedAt?: string
      proposal?: VideoDraftProposal
    },
  ): AssistantToolCall {
    return {
      id,
      toolName: name,
      tier: ASSISTANT_TOOL_TIERS[name],
      title: truncate(patch.title ?? ASSISTANT_TOOL_LABELS[name], ASSISTANT_TOOL_TITLE_MAX_CHARS),
      args,
      status,
      resultSummary:
        patch.resultSummary === undefined
          ? null
          : truncate(patch.resultSummary, ASSISTANT_TOOL_SUMMARY_MAX_CHARS),
      warning: patch.warning ? truncate(patch.warning, ASSISTANT_TOOL_SUMMARY_MAX_CHARS) : null,
      targetSection: ASSISTANT_TOOL_SECTIONS[name],
      targetRefId: patch.targetRefId ?? null,
      executedAt: patch.executedAt ?? null,
      ...(patch.proposal && { proposal: patch.proposal }),
    }
  }
}
