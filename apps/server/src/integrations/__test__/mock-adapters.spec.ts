/**
 * @file mock 适配器测试
 * @description 验证 mock 适配器的确定性与关键约束（向量维度与单位长度、采集结果含重复内容等）。
 */
import { IntelSourceType } from '@knowframe/shared'
import { MockCrawlerAdapter } from '../crawler/adapters/mock.adapter'
import { MockLlmAdapter, hashingEmbedding } from '../llm/adapters/mock.adapter'

const cosine = (a: number[], b: number[]): number => a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0)

describe('MockLlmAdapter.embed', () => {
  it('返回指定维度的单位向量，且相同文本结果一致', async () => {
    const llm = new MockLlmAdapter()
    const [a, b] = await llm.embed({ texts: ['新品发布会', '新品发布会'], dimensions: 64 })
    expect(a).toHaveLength(64)
    expect(cosine(a!, a!)).toBeCloseTo(1, 6)
    expect(a).toEqual(b)
  })

  it('文本重叠越多相似度越高', () => {
    const base = hashingEmbedding('智能手表续航提升', 256)
    const close = hashingEmbedding('智能手表续航', 256)
    const far = hashingEmbedding('咖啡烘焙技巧', 256)
    expect(cosine(base, close)).toBeGreaterThan(cosine(base, far))
  })

  it('空文本退化为非零向量，避免余弦距离无定义', () => {
    expect(hashingEmbedding('   ', 8)).toEqual([1, 0, 0, 0, 0, 0, 0, 0])
  })
})

describe('MockLlmAdapter.generateText', () => {
  it('返工提示词会得到包含调整说明的脚本', async () => {
    const llm = new MockLlmAdapter()
    expect(await llm.generateText({ prompt: '普通需求' })).not.toContain('调整')
    expect(await llm.generateText({ prompt: '【审核意见】字幕错误' })).toContain('调整')
  })
})

describe('MockCrawlerAdapter', () => {
  it('每个关键词返回 limit 条，其中最后一条与第一条内容重复', async () => {
    const docs = await new MockCrawlerAdapter().search({
      keywords: ['手表'],
      sourceType: IntelSourceType.INDUSTRY,
      limit: 3,
    })
    expect(docs).toHaveLength(3)
    expect(docs[2]!.rawContent).toBe(docs[0]!.rawContent)
    expect(new Set(docs.map(d => d.url)).size).toBe(3)
  })
})
