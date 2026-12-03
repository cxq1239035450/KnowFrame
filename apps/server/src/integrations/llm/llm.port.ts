/**
 * @file 大模型能力接口
 * @description 定义文本生成与向量化接口及注入 token。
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

export interface LlmPort {
  generateText(input: GenerateTextInput): Promise<string>
  /** 返回与 texts 一一对应、长度为 dimensions 的单位向量 */
  embed(input: EmbedInput): Promise<number[][]>
}
