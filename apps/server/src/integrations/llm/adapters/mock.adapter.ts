/**
 * @file 大模型 mock 适配器
 * @description 生成固定结构的示例脚本；向量化使用字符二元组哈希，相同文本得到相同向量、文本重叠越多越相似，便于本地验证检索链路。
 */
import type { EmbedInput, GenerateTextInput, LlmPort } from '../llm.port'

/** 视频模块在返工时会在提示词中带上该标记 */
const REWORK_MARKER = '【审核意见】'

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
