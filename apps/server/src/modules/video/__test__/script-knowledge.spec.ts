/**
 * @file 视频脚本知识检索测试
 * @description 验证检索语句的拼装（没有文案时不检索、附修改意见与投放目标、长度上限）、参考资料的编号格式、画像/爆款规律的匹配说明与可引用编号列表。
 */
import {
  availableCreativeRefs,
  buildKnowledgeQuery,
  formatIntelReference,
  formatKnowledgeReferences,
  KNOWLEDGE_QUERY_MAX_LENGTH,
} from '../studio/script-knowledge'

const ENTRY_ID = '11111111-1111-4111-8111-111111111111'

describe('buildKnowledgeQuery', () => {
  it('没有文案（只有参考图片）时返回 undefined', () => {
    const base = { placement: 'tiktok-feed', market: 'global' } as const
    expect(buildKnowledgeQuery({ ...base, inputText: null })).toBeUndefined()
    expect(buildKnowledgeQuery({ ...base, inputText: '   ' })).toBeUndefined()
  })

  it('由文案、修改意见与投放位置、市场组成，并限制长度', () => {
    const query = buildKnowledgeQuery({
      inputText: ' 降噪耳机 ',
      revisionNote: '突出续航',
      placement: 'tiktok-feed',
      market: 'global',
    })
    expect(query?.split('\n').slice(0, 2)).toEqual(['降噪耳机', '突出续航'])
    expect(query).toContain('TikTok')

    const long = buildKnowledgeQuery({
      inputText: 'a'.repeat(5000),
      placement: 'tiktok-feed',
      market: 'global',
    })
    expect(long).toHaveLength(KNOWLEDGE_QUERY_MAX_LENGTH)
  })
})

describe('formatKnowledgeReferences', () => {
  it('按顺序编号为 [K1]…，摘录合并空白，没有来源链接时标注条目版本', () => {
    const hit = (title: string, sourceUrl: string | null) => ({
      entryId: ENTRY_ID,
      version: 3,
      title,
      excerpt: '第一行\n  第二行',
      score: 0.8,
      citation: { entryId: ENTRY_ID, version: 3, title, sourceUrl },
    })
    expect(
      formatKnowledgeReferences([hit('甲', 'https://example.com/a'), hit('乙', null)]),
    ).toEqual([
      '[K1] 甲（https://example.com/a）：第一行 第二行',
      '[K2] 乙（知识库条目 v3）：第一行 第二行',
    ])
  })
})

describe('formatIntelReference', () => {
  const reference = {
    title: '画像',
    content: '  正文  ',
    topicName: null,
    market: 'us',
    language: 'zh-CN',
    matchLevel: 'market',
  } as const

  it('标注行业与匹配程度，正文去掉首尾空白', () => {
    const [head, body] = formatIntelReference('P1', reference)
    expect(head).toBe(
      '[P1] 画像（行业：通用；版位与市场（美国）一致，语言为 简体中文，与本次输出语言不同）',
    )
    expect(body).toBe('正文')
  })
})

describe('availableCreativeRefs', () => {
  it('按 P1、T1、K1… 的顺序列出有的资料', () => {
    expect(availableCreativeRefs({ hasPersona: true, hasTrend: false, knowledgeCount: 2 })).toEqual(
      ['P1', 'K1', 'K2'],
    )
    expect(
      availableCreativeRefs({ hasPersona: false, hasTrend: false, knowledgeCount: 0 }),
    ).toEqual([])
  })
})
