/**
 * @file 首页助手多步工具循环
 * @description 由后端控制的工具调用循环，提供 agent（AGENT_PORT 结构化输出，每一步返回要调用的工具）与 llm（LLM_PORT 原生 Function Calling）两种驱动：每步把模型请求的工具交给绑定了会话作用范围的注册表执行（只读工具并行、草稿修改提案与 L1 依次执行、L2 只登记待确认单），把结果回传给模型继续推理；最多执行 ASSISTANT_MAX_TOOL_STEPS 步、记录 ASSISTANT_MAX_TOOL_CALLS 个调用，用完后要求模型直接回答。工具调用 id 为确定性的 `<messageId>-step-<步数>-<序号>`。每步结束后通过回调持久化轨迹，便于失败时保留已执行的记录。
 */
import {
  ASSISTANT_MAX_TOOL_CALLS,
  ASSISTANT_MAX_TOOL_STEPS,
  AgentOperation,
  ASSISTANT_TOOL_TIERS,
  type AssistantToolCall,
  AssistantToolTier,
} from '@knowframe/shared'
import type { AgentPort } from '@integrations/agent/agent.port'
import type { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import type { LlmChatMessage, LlmPort } from '@integrations/llm/llm.port'
import {
  isAssistantToolName,
  type ScopedToolRegistry,
  type ToolInvocationResult,
} from '../tools/home-tool.registry'
import { parseAgentStep } from './assistant-normalize'
import { type AgentStepTrace, agentStepJsonSchema, buildAgentStepPrompt } from './assistant-prompt'

export interface ToolStepRequest {
  name: string
  rawArgs: unknown
}

export interface ToolStepResult {
  /** 本步记录的工具调用（未知工具名与超出上限的请求不记录） */
  calls: AssistantToolCall[]
  /** 与请求一一对应、回传给模型的结果 */
  contents: string[]
}

export interface ToolLoopResult {
  /** 模型的最终回答，可能为空字符串，由调用方兜底 */
  reply: string
  /** 模型给出的跳转建议，未经规范化 */
  rawActions: unknown[]
  toolCalls: AssistantToolCall[]
  engine: string
  durationMs: number
}

export interface ToolLoopInput {
  messageId: string
  /** 回答任务的 jobId，用于生成每一步的幂等键 */
  jobId: string
  /** 系统说明与业务上下文 */
  context: string
  question: string
  timeoutMs: number
  /** 每一步工具调用完成后回调，参数为到目前为止的全部记录 */
  onStep: (calls: AssistantToolCall[]) => Promise<void>
}

export const toolCallId = (messageId: string, step: number, index: number): string =>
  `${messageId}-step-${step}-${index}`

const OVER_LIMIT_CONTENT = JSON.stringify({ error: '超出单次回答的工具调用数量上限，未执行' })

const tierOf = (name: string): AssistantToolTier =>
  isAssistantToolName(name) ? ASSISTANT_TOOL_TIERS[name] : AssistantToolTier.READ

/** 执行一步工具调用：只读并行，草稿修改提案与 L1 依次执行，L2 依次登记待确认单；超出 budget 的请求不执行 */
export async function runToolStep(
  registry: ScopedToolRegistry,
  messageId: string,
  step: number,
  requests: readonly ToolStepRequest[],
  budget: number,
): Promise<ToolStepResult> {
  const slots = requests.map((request, index) => ({ request, index }))
  const accepted = slots.slice(0, Math.max(0, budget))
  const outcomes = new Map<number, ToolInvocationResult>()
  const invoke = async (slot: (typeof slots)[number]): Promise<void> => {
    outcomes.set(
      slot.index,
      await registry.invoke({
        id: toolCallId(messageId, step, slot.index),
        name: slot.request.name,
        rawArgs: slot.request.rawArgs,
      }),
    )
  }

  await Promise.all(
    accepted.filter(slot => tierOf(slot.request.name) === AssistantToolTier.READ).map(invoke),
  )
  for (const tier of [AssistantToolTier.PROPOSAL, AssistantToolTier.L1, AssistantToolTier.L2]) {
    for (const slot of accepted.filter(item => tierOf(item.request.name) === tier)) {
      await invoke(slot)
    }
  }

  const calls: AssistantToolCall[] = []
  const contents = slots.map(slot => {
    const outcome = outcomes.get(slot.index)
    if (!outcome) return OVER_LIMIT_CONTENT
    if (outcome.call) calls.push(outcome.call)
    return outcome.content
  })
  return { calls, contents }
}

const stringifyArgs = (raw: unknown): string =>
  typeof raw === 'string' ? raw : (JSON.stringify(raw ?? {}) ?? '{}')

/** agent 驱动：每一步调用 answerAssistant，按结构化输出中的 toolCalls 执行工具，直到不再调用工具 */
export async function runAgentToolLoop(
  deps: { agent: AgentPort; registry: ScopedToolRegistry },
  input: ToolLoopInput,
): Promise<ToolLoopResult> {
  const calls: AssistantToolCall[] = []
  const steps: AgentStepTrace[] = []
  const definitions = deps.registry.definitions()
  let durationMs = 0
  for (let step = 1; ; step++) {
    const allowTools = step <= ASSISTANT_MAX_TOOL_STEPS && calls.length < ASSISTANT_MAX_TOOL_CALLS
    const output = await deps.agent.answerAssistant({
      idempotencyKey: `${input.jobId}-step-${step}`,
      prompt: buildAgentStepPrompt({
        context: input.context,
        question: input.question,
        tools: allowTools ? definitions : null,
        steps,
      }),
      outputSchema: agentStepJsonSchema(
        allowTools,
        definitions.map(tool => tool.name),
      ),
      timeoutMs: input.timeoutMs,
    })
    durationMs += output.durationMs
    const parsed = parseAgentStep(output.output)
    if (!allowTools || parsed.toolCalls.length === 0) {
      return {
        reply: parsed.reply,
        rawActions: parsed.actions,
        toolCalls: calls,
        engine: output.engine,
        durationMs,
      }
    }

    const requests = parsed.toolCalls.map(call => ({ name: call.name, rawArgs: call.arguments }))
    const result = await runToolStep(
      deps.registry,
      input.messageId,
      step,
      requests,
      ASSISTANT_MAX_TOOL_CALLS - calls.length,
    )
    calls.push(...result.calls)
    steps.push({
      step,
      entries: requests.map((request, index) => ({
        name: request.name,
        arguments: stringifyArgs(request.rawArgs),
        content: result.contents[index] ?? '',
      })),
    })
    await input.onStep([...calls])
  }
}

/** llm 驱动：原生 Function Calling，把工具结果作为 tool 消息回传，直到模型不再请求工具 */
export async function runLlmToolLoop(
  deps: {
    llm: LlmPort
    registry: ScopedToolRegistry
    trace?: AgentTraceService
    provider?: string
    engine?: string
  },
  input: ToolLoopInput & { history: readonly LlmChatMessage[] },
): Promise<ToolLoopResult> {
  const calls: AssistantToolCall[] = []
  const messages: LlmChatMessage[] = [
    { role: 'system', content: input.context },
    ...input.history,
    { role: 'user', content: input.question },
  ]
  let durationMs = 0
  for (let step = 1; ; step++) {
    const allowTools = step <= ASSISTANT_MAX_TOOL_STEPS && calls.length < ASSISTANT_MAX_TOOL_CALLS
    const request = {
      messages,
      tools: allowTools ? deps.registry.definitions() : [],
      timeoutMs: input.timeoutMs,
    }
    const invoke = () => deps.llm.chatWithTools(request)
    const recordedInput = { ...request, idempotencyKey: input.jobId + '-step-' + step }
    const turn = deps.trace
      ? await deps.trace.run(
          {
            operation: AgentOperation.ANSWER_ASSISTANT,
            provider: deps.provider ?? 'llm',
            engine: deps.engine ?? 'unknown',
            input: recordedInput,
          },
          invoke,
        )
      : await invoke()
    durationMs += turn.durationMs
    if (!allowTools || turn.toolCalls.length === 0) {
      return {
        reply: turn.content ?? '',
        rawActions: [],
        toolCalls: calls,
        engine: turn.engine,
        durationMs,
      }
    }

    messages.push({ role: 'assistant', content: turn.content, toolCalls: turn.toolCalls })
    const result = await runToolStep(
      deps.registry,
      input.messageId,
      step,
      turn.toolCalls.map(call => ({ name: call.name, rawArgs: call.arguments })),
      ASSISTANT_MAX_TOOL_CALLS - calls.length,
    )
    calls.push(...result.calls)
    turn.toolCalls.forEach((call, index) => {
      messages.push({ role: 'tool', toolCallId: call.id, content: result.contents[index] ?? '' })
    })
    await input.onStep([...calls])
  }
}
