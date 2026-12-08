/**
 * @file 情报管线测试
 * @description 验证清洗、内容哈希归一化、去重与溯源校验（溯源的市场、语言与行业采集配置缺省为全球、不限与未关联）。
 */
import { IntelSourceType } from '@knowframe/shared'
import { cleanText } from '../pipeline/clean'
import { contentHashOf, dedupeByHash } from '../pipeline/dedupe'
import { runIntelPipeline } from '../pipeline/intel-pipeline'

const doc = (
  overrides: Partial<{
    url: string
    rawContent: string
    title: string
    publishedAt: string | null
  }> = {},
) => ({
  url: 'https://example.com/a',
  sourceName: '示例',
  title: '标题',
  rawContent: '<p>正文</p>',
  publishedAt: null,
  ...overrides,
})

describe('cleanText', () => {
  it('去除标签、脚本与实体并压缩空白', () => {
    expect(cleanText('<div>\n <script>alert(1)</script><b>你好</b>&nbsp;&amp; 世界 </div>')).toBe(
      '你好 & 世界',
    )
  })
})

describe('contentHashOf', () => {
  it('忽略空白与大小写差异', () => {
    expect(contentHashOf('Hello  世界')).toBe(contentHashOf('hello世界'))
    expect(contentHashOf('a')).not.toBe(contentHashOf('b'))
  })
})

describe('dedupeByHash', () => {
  it('保留首次出现的条目', () => {
    const items = [
      { contentHash: 'x', n: 1 },
      { contentHash: 'y', n: 2 },
      { contentHash: 'x', n: 3 },
    ]
    expect(dedupeByHash(items).map(i => i.n)).toEqual([1, 2])
  })
})

describe('runIntelPipeline', () => {
  const fetchedAt = '2026-01-01T00:00:00.000Z'

  it('输出带溯源信息的资料，并去除跨来源的重复内容', () => {
    const items = runIntelPipeline(
      [
        { sourceType: IntelSourceType.INDUSTRY, doc: doc({ publishedAt: '2026-01-02' }) },
        {
          sourceType: IntelSourceType.COMPETITOR,
          doc: doc({ url: 'https://example.com/b', rawContent: '正文' }),
        },
      ],
      fetchedAt,
    )
    expect(items).toHaveLength(1)
    expect(items[0]!.provenance).toEqual({
      sourceType: 'industry',
      sourceUrl: 'https://example.com/a',
      sourceName: '示例',
      fetchedAt,
      publishedAt: '2026-01-02T00:00:00.000Z',
      market: 'global',
      language: null,
      topicId: null,
    })
  })

  it('丢弃来源地址非法或正文为空的文档，非法发布时间置空', () => {
    const items = runIntelPipeline(
      [
        { sourceType: IntelSourceType.INDUSTRY, doc: doc({ url: 'not-a-url' }) },
        { sourceType: IntelSourceType.INDUSTRY, doc: doc({ rawContent: '<p> </p>' }) },
        {
          sourceType: IntelSourceType.REFERENCE,
          doc: doc({ rawContent: '有效', publishedAt: 'bad-date' }),
        },
      ],
      fetchedAt,
    )
    expect(items).toHaveLength(1)
    expect(items[0]!.provenance.publishedAt).toBeNull()
  })
})
