/**
 * @file 大模型 OpenAI 兼容适配器
 * @description 调用 OpenAI 兼容的 `/chat/completions`（带 tools 的原生 Function Calling，OpenAI / Gemini / DeepSeek / 本地 vLLM、Ollama 等）与 `/embeddings` 接口；负责超时控制、错误转换为 IntegrationError（标明是否可重试）与返回数据的 Zod 校验。未配置向量模型时向量化沿用 mock 的哈希向量，避免只为对话接入大模型时改变知识库已有向量的来源。
 */
import { z } from 'zod'
import { describeNetworkError, IntegrationError } from '../../integration.error'
import type {
  EmbedInput,
  GenerateTextInput,
  LlmChatMessage,
  LlmPort,
  LlmToolChatInput,
  LlmToolChatTurn,
} from '../llm.port'
import { hashingEmbedding } from './mock.adapter'

export interface OpenAiCompatibleLlmOptions {
  /** 形如 https://api.openai.com/v1，不含 /chat/completions */
  apiUrl: string
  /** 本地服务未开启鉴权时为空 */
  apiKey?: string
  chatModel: string
  /** 为空时向量化使用哈希向量 */
  embeddingModel?: string
  /** 单次 HTTP 请求的超时上限；调用方给出的 timeoutMs 更短时以调用方为准 */
  requestTimeoutMs: number
}

const CAPABILITY = 'llm'

const ToolCallSchema = z.object({
  id: z.string().min(1),
  type: z.literal('function').optional(),
  function: z.object({
    name: z.string().min(1),
    // 部分兼容实现在无参数时省略 arguments 或返回 null
    arguments: z.string().nullish(),
  }),
})

const ChatResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z.array(ToolCallSchema).nullish(),
        }),
      }),
    )
    .min(1),
})

const EmbeddingResponseSchema = z.object({
  data: z.array(z.object({ index: z.number().int().min(0), embedding: z.array(z.number()) })),
})

function errorName(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    typeof error.name === 'string'
    ? error.name
    : undefined
}

function toWireMessage(message: LlmChatMessage): Record<string, unknown> {
  switch (message.role) {
    case 'system':
    case 'user':
      return { role: message.role, content: message.content }
    case 'assistant':
      return {
        role: 'assistant',
        content: message.content,
        ...(message.toolCalls?.length
          ? {
              tool_calls: message.toolCalls.map(call => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: call.arguments },
              })),
            }
          : {}),
      }
    case 'tool':
      return { role: 'tool', tool_call_id: message.toolCallId, content: message.content }
  }
}

function normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, x) => sum + x * x, 0))
  return norm === 0 ? vector : vector.map(x => x / norm)
}

export class OpenAiCompatibleLlmAdapter implements LlmPort {
  private readonly baseUrl: string

  constructor(private readonly options: OpenAiCompatibleLlmOptions) {
    this.baseUrl = options.apiUrl.replace(/\/+$/, '')
  }

  async generateText(input: GenerateTextInput): Promise<string> {
    const messages: LlmChatMessage[] = [
      ...(input.system ? [{ role: 'system' as const, content: input.system }] : []),
      { role: 'user', content: input.prompt },
    ]
    const turn = await this.chatWithTools({
      messages,
      tools: [],
      timeoutMs: this.options.requestTimeoutMs,
    })
    return turn.content ?? ''
  }

  async chatWithTools(input: LlmToolChatInput): Promise<LlmToolChatTurn> {
    const startedAt = Date.now()
    const raw = await this.post(
      '/chat/completions',
      {
        model: this.options.chatModel,
        messages: input.messages.map(toWireMessage),
        ...(input.tools.length > 0
          ? {
              tools: input.tools.map(tool => ({
                type: 'function',
                function: {
                  name: tool.name,
                  description: tool.description,
                  parameters: tool.parameters,
                },
              })),
              tool_choice: 'auto',
            }
          : {}),
      },
      input.timeoutMs,
    )
    const parsed = ChatResponseSchema.safeParse(raw)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `大模型返回格式不符合预期：${z.prettifyError(parsed.error)}`,
        false,
      )
    }
    const message = parsed.data.choices[0]!.message
    return {
      content: message.content?.trim() ? message.content : null,
      toolCalls: (message.tool_calls ?? []).map(call => ({
        id: call.id,
        name: call.function.name,
        arguments: call.function.arguments ?? '{}',
      })),
      engine: this.options.chatModel,
      durationMs: Date.now() - startedAt,
    }
  }

  async embed(input: EmbedInput): Promise<number[][]> {
    const model = this.options.embeddingModel
    if (!model) return input.texts.map(text => hashingEmbedding(text, input.dimensions))
    if (input.texts.length === 0) return []
    const raw = await this.post(
      '/embeddings',
      { model, input: input.texts, dimensions: input.dimensions },
      this.options.requestTimeoutMs,
    )
    const parsed = EmbeddingResponseSchema.safeParse(raw)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `向量接口返回格式不符合预期：${z.prettifyError(parsed.error)}`,
        false,
      )
    }
    const vectors = [...parsed.data.data].sort((a, b) => a.index - b.index)
    if (
      vectors.length !== input.texts.length ||
      vectors.some(item => item.embedding.length !== input.dimensions)
    ) {
      throw new IntegrationError(
        CAPABILITY,
        `向量接口返回的数量或维度不符（期望 ${input.texts.length} 条、${input.dimensions} 维）`,
        false,
      )
    }
    return vectors.map(item => normalize(item.embedding))
  }

  private async post(
    path: string,
    body: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<unknown> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (this.options.apiKey) headers.Authorization = `Bearer ${this.options.apiKey}`
    const timeout = Math.max(1, Math.min(timeoutMs, this.options.requestTimeoutMs))

    let response: Response
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      })
    } catch (error) {
      const message =
        errorName(error) === 'TimeoutError'
          ? `大模型请求超时（${timeout}ms）`
          : `无法连接大模型服务：${describeNetworkError(error)}`
      throw new IntegrationError(CAPABILITY, message, true, { cause: error })
    }

    if (!response.ok) {
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500
      const detail = (await response.text().catch(() => '')).slice(0, 200)
      throw new IntegrationError(
        CAPABILITY,
        `大模型服务返回 HTTP ${response.status}：${detail}`,
        retryable,
      )
    }

    try {
      return await response.json()
    } catch (error) {
      throw new IntegrationError(CAPABILITY, '大模型服务返回的不是合法 JSON', true, {
        cause: error,
      })
    }
  }
}
