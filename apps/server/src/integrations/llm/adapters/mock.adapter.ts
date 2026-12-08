/**
 * @file 大模型 mock 适配器
 * @description 不调用外部服务：文本生成返回固定结构的示例文案（当前没有调用方）；工具调用对话按用户最后一条消息中的关键词确定性地选择工具（先查询、再执行写操作，只选择本轮提供的工具），拿到工具结果后返回固定格式的总结；向量化使用字符二元组哈希，相同文本得到相同向量、文本重叠越多越相似，便于本地验证检索链路。
 */
import { createHash } from 'crypto'
import { planMockToolCalls } from '../../mock-tool-planner'
import type {
  EmbedInput,
  GenerateTextInput,
  LlmChatMessage,
  LlmPort,
  LlmToolCallRequest,
  LlmToolChatInput,
  LlmToolChatTurn,
} from '../llm.port'

/** 提示词带上该标记时模拟按审核意见修改后的输出 */
const REWORK_MARKER = '【审核意见】'

const digestOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 8)

function lastUserMessage(messages: readonly LlmChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message?.role === 'user') return message.content
  }
  return ''
}

/** 当前问题之后模型已请求过的工具 */
function calledSinceQuestion(messages: readonly LlmChatMessage[]): LlmToolCallRequest[][] {
  const steps: LlmToolCallRequest[][] = []
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (!message || message.role === 'user') break
    if (message.role === 'assistant' && message.toolCalls?.length) steps.unshift(message.toolCalls)
  }
  return steps
}

export class MockLlmAdapter implements LlmPort {
  async generateText(input: GenerateTextInput): Promise<string> {
    const lines = [
      '开场：用一句话点出主题与观众关心的问题。',
      '背景：结合采集到的行业与竞品资料说明现状。',
      '亮点：逐条展示产品的核心卖点与使用场景。',
      '收尾：总结价值并引导观众采取行动。',
    ]
    if (input.prompt.includes(REWORK_MARKER)) {
      lines.push('调整：已根据审核意见修改相关画面与文案。')
    }
    return lines.join('')
  }

  async chatWithTools(input: LlmToolChatInput): Promise<LlmToolChatTurn> {
    const question = lastUserMessage(input.messages)
    const steps = calledSinceQuestion(input.messages)
    const planned = planMockToolCalls({
      question,
      completedSteps: steps.length,
      available: new Set(input.tools.map(tool => tool.name)),
      called: new Set(steps.flat().map(call => call.name)),
    })
    if (planned.length > 0) {
      return {
        content: null,
        toolCalls: planned.map((call, index) => ({
          id: `mock-call-${steps.length + 1}-${index}`,
          name: call.name,
          arguments: JSON.stringify(call.args),
        })),
        engine: 'mock',
        durationMs: 0,
      }
    }

    const digest = digestOf(question)
    const names = steps.flat().map(call => call.name)
    const content =
      names.length > 0
        ? `这是本地模拟大模型的回答（${digest}）：已依次调用 ${names.join(' → ')}，结果见上方工具轨迹；需要确认的操作请点击卡片或回复“确认执行”。`
        : `这是本地模拟大模型的回答（${digest}）：这个问题不需要调用工具。配置 LLM_PROVIDER=openai-compatible 后可获得真实推理。`
    return { content, toolCalls: [], engine: 'mock', durationMs: 0 }
  }

  async embed(input: EmbedInput): Promise<number[][]> {
    return input.texts.map(text => hashingEmbedding(text, input.dimensions))
  }
}

export function hashingEmbedding(text: string, dimensions: number): number[] {
  const vector = new Array<number>(dimensions).fill(0)
  const chars = Array.from(text.replace(/\s+/g, '').toLowerCase())
  chars.forEach((char, i) => {
    const index = fnv1a(char + (chars[i + 1] ?? '')) % dimensions
    vector[index] = (vector[index] ?? 0) + 1
  })
  const norm = Math.sqrt(vector.reduce((sum, x) => sum + x * x, 0))
  if (norm === 0) {
    // 零向量的余弦距离无定义，空文本退化为固定方向
    vector[0] = 1
    return vector
  }
  return vector.map(x => x / norm)
}

function fnv1a(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}
