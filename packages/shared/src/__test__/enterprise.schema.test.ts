/**
 * @file 企业画像 schema 测试
 * @description 覆盖企业画像的新建与编辑请求（官网协议、Hashtag 规范化、关键词去重）、由画像生成行业采集配置建议时的截断，以及画像要点文本的组成。
 */
import { describe, expect, it } from 'vitest'
import {
  buildEnterpriseProfileDigest,
  buildEnterpriseTopicSuggestion,
  CreateEnterpriseProfileRequestSchema,
  EnterpriseProfileContentSchema,
  INTEL_TOPIC_MAX_KEYWORDS,
  PersonaConfidence,
  UpdateEnterpriseProfileRequestSchema,
} from '../index'

const editable = {
  name: 'DQSV',
  summary: '工业阀门制造商，提供控制阀与严苛工况阀门',
  industry: '工业阀门制造',
  products: [{ name: '单座控制阀', category: '控制阀', description: '' }],
  applications: ['油气', '核电'],
  targetCustomers: ['EPC 工程公司采购'],
  sellingPoints: ['按项目选型、加工与测试'],
  markets: ['全球'],
  keywords: ['control valve', 'gate valve', 'control valve'],
  wantedContent: ['工厂生产与测试'],
  excludedContent: ['家装水管 DIY'],
}

describe('企业画像请求', () => {
  it('新建只接受 http(s) 官网，说明默认为 null', () => {
    expect(
      CreateEnterpriseProfileRequestSchema.parse({ website: 'https://dqsvalve.com/' }),
    ).toEqual({ website: 'https://dqsvalve.com/', note: null })
    expect(CreateEnterpriseProfileRequestSchema.safeParse({ website: 'ftp://x.com' }).success).toBe(
      false,
    )
  })

  it('编辑时规范化 Hashtag、关键词去重；没有产品或关键词时不合法', () => {
    const parsed = UpdateEnterpriseProfileRequestSchema.parse({
      ...editable,
      hashtags: ['valve', '#Valve', '#controlvalve'],
    })
    expect(parsed.hashtags).toEqual(['#valve', '#controlvalve'])
    expect(parsed.keywords).toEqual(['control valve', 'gate valve'])
    expect(
      UpdateEnterpriseProfileRequestSchema.safeParse({ ...editable, products: [] }).success,
    ).toBe(false)
    expect(
      UpdateEnterpriseProfileRequestSchema.safeParse({ ...editable, keywords: [] }).success,
    ).toBe(false)
  })

  it('画像内容带置信度与依据', () => {
    const content = {
      ...editable,
      hashtags: ['#valve'],
      confidence: PersonaConfidence.HIGH,
      evidence: [{ url: 'https://dqsvalve.com/products', note: '产品列表' }],
    }
    expect(EnterpriseProfileContentSchema.safeParse(content).success).toBe(true)
    expect(
      EnterpriseProfileContentSchema.safeParse({ ...content, confidence: 'sure' }).success,
    ).toBe(false)
  })
})

describe('buildEnterpriseTopicSuggestion', () => {
  it('关键词截成配置允许的数量与长度，采集全部版位', () => {
    const keywords = Array.from({ length: 15 }, (_, index) => `valve ${index}`)
    const suggestion = buildEnterpriseTopicSuggestion({
      name: 'DQSV',
      keywords: ['x'.repeat(80), ...keywords],
      hashtags: ['#valve'],
    })
    expect(suggestion.name).toBe('DQSV 行业')
    expect(suggestion.keywords).toHaveLength(INTEL_TOPIC_MAX_KEYWORDS)
    expect(suggestion.keywords[0]).toHaveLength(50)
    expect(suggestion.hashtags).toEqual(['#valve'])
    expect(suggestion.placements.length).toBeGreaterThan(1)
    expect(suggestion.enabled).toBe(true)
  })
})

describe('buildEnterpriseProfileDigest', () => {
  it('要点包含企业、产品、目标客户与想要/不想要的内容', () => {
    const digest = buildEnterpriseProfileDigest({ ...editable, hashtags: ['#valve'] })
    expect(digest).toContain('企业：DQSV（工业阀门制造）')
    expect(digest).toContain('产品：单座控制阀（控制阀）')
    expect(digest).toContain('目标客户：EPC 工程公司采购')
    expect(digest).toContain('想要的内容：工厂生产与测试')
    expect(digest).toContain('不想要的内容：家装水管 DIY')
    expect(digest).toContain('Hashtag：#valve')
  })
})
