/**
 * @file 首页助手回答规范化
 * @description 校验并规范化 Agent / 大模型返回的结果（纯函数）：回答正文去空白并截断；新回答的 actions 只保留合法的页面跳转（L1 / L2 操作一律走工具调用，旧的可执行建议不再生成），去重并限制数量；解析 agent 驱动每一步结构化输出中的工具调用请求。
 */
import {
  ASSISTANT_ACTION_LABEL_MAX_CHARS,
  ASSISTANT_MAX_ACTIONS,
  ASSISTANT_REPLY_MAX_CHARS,
  type AssistantNavigateAction,
  AssistantNavigateActionSchema,
} from '@knowframe/shared'
import { z } from 'zod'

const RawReplySchema = z.object({
  reply: z.string(),
  actions: z.array(z.unknown()).nullish(),
})

const RawAgentStepSchema = RawReplySchema.extend({
  toolCalls: z
    .array(z.object({ name: z.string(), arguments: z.unknown() }))
    .nullish()
    .transform(calls => calls ?? []),
})

export interface NormalizedAssistantReply {
  reply: string
  actions: AssistantNavigateAction[]
}

export interface AgentStepOutput {
  /** 可能为空字符串（只请求调用工具时） */
  reply: string
  actions: unknown[]
  toolCalls: Array<{ name: string; arguments: unknown }>
}

const truncate = (text: string, max: number): string => Array.from(text).slice(0, max).join('')

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function toNavigateAction(raw: unknown): AssistantNavigateAction | null {
  if (!isRecord(raw) || typeof raw.label !== 'string') return null
  const parsed = AssistantNavigateActionSchema.safeParse({
    type: raw.type,
    section: raw.section,
    label: truncate(raw.label.trim(), ASSISTANT_ACTION_LABEL_MAX_CHARS),
  })
  return parsed.success ? parsed.data : null
}

export function normalizeNavigateActions(raw: readonly unknown[]): AssistantNavigateAction[] {
  const seen = new Set<string>()
  const actions: AssistantNavigateAction[] = []
  for (const item of raw) {
    const action = toNavigateAction(item)
    if (!action || seen.has(action.section)) continue
    seen.add(action.section)
    actions.push(action)
  }
  return actions.slice(0, ASSISTANT_MAX_ACTIONS)
}

export function normalizeAssistantReply(raw: unknown): NormalizedAssistantReply {
  const parsed = RawReplySchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error(`Agent 返回的回答不符合要求：${z.prettifyError(parsed.error)}`)
  }
  const reply = truncate(parsed.data.reply.trim(), ASSISTANT_REPLY_MAX_CHARS)
  if (!reply) throw new Error('Agent 返回了空回答')
  return { reply, actions: normalizeNavigateActions(parsed.data.actions ?? []) }
}

export function parseAgentStep(raw: unknown): AgentStepOutput {
  const parsed = RawAgentStepSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error(`Agent 返回的回答不符合要求：${z.prettifyError(parsed.error)}`)
  }
  return {
    reply: parsed.data.reply,
    actions: parsed.data.actions ?? [],
    toolCalls: parsed.data.toolCalls,
  }
}
