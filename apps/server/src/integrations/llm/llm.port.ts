/**
 * @file 大模型能力接口
 * @description 定义文本生成、原生工具调用对话（Function Calling）与向量化接口及注入 token。知识库入库与检索调用 embed；首页助手在 ASSISTANT_DRIVER=llm 时调用 chatWithTools 驱动多步工具循环；generateText 当前没有调用方，保留供后续使用。入参与返回值只使用项目自己的类型。
 */
export const LLM_PORT = Symbol('LLM_PORT')

export interface GenerateTextInput {
  system?: string
  prompt: string
}

export interface EmbedInput {
  texts: string[]
  /** 向量维度，必须与数据库向量列一致 */
  dimensions: number
}

/** 提供给模型的工具定义；parameters 为 JSON Schema（type = object） */
export interface LlmToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
}

/** 模型请求调用的一个工具；arguments 为模型给出的原始 JSON 文本，由调用方解析与校验 */
export interface LlmToolCallRequest {
  id: string
  name: string
  arguments: string
}

export type LlmChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; toolCalls?: LlmToolCallRequest[] }
  | { role: 'tool'; toolCallId: string; content: string }

export interface LlmToolChatInput {
  messages: LlmChatMessage[]
  /** 为空数组时模型只能直接回答 */
  tools: LlmToolDefinition[]
  timeoutMs: number
}

export interface LlmToolChatTurn {
  /** 模型的文字回复；只请求调用工具时可能为 null */
  content: string | null
  toolCalls: LlmToolCallRequest[]
  engine: string
  durationMs: number
}

export interface LlmPort {
  /** 当前没有调用方 */
  generateText(input: GenerateTextInput): Promise<string>
  /** 一轮带工具定义的对话：返回模型的回复与请求调用的工具，工具由调用方执行后再追加 tool 消息继续下一轮 */
  chatWithTools(input: LlmToolChatInput): Promise<LlmToolChatTurn>
  /** 返回与 texts 一一对应、长度为 dimensions 的单位向量 */
  embed(input: EmbedInput): Promise<number[][]>
}
