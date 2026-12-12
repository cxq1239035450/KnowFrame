/**
 * @file 企业画像结果规范化测试
 * @description 验证 Agent 画像结果的清洗：文字去空白、产品与列表去重、Hashtag 规范化、无效置信度按 low、只保留官网页面作为依据；缺少名称、产品、关键词或官网依据时抛出 EnterpriseOutputError。
 */
import { PersonaConfidence } from '@knowframe/shared'
import { EnterpriseOutputError } from '../enterprise-output'
import { normalizeEnterpriseProfile } from '../profiles/enterprise-profile-normalize'

const raw = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  name: '  DQSV  ',
  summary: '工业阀门制造商',
  industry: '工业阀门',
  products: [
    { name: '控制阀', category: '阀门', description: '调节' },
    { name: '控制阀', category: '阀门', description: '重复' },
    { name: '', category: 'x', description: '' },
    'bad',
  ],
  applications: ['油气', '油气', ' 核电 '],
  targetCustomers: ['EPC'],
  sellingPoints: ['测试'],
  markets: [],
  keywords: ['control valve', 'Control Valve', '控制阀'],
  hashtags: ['industrialvalve', '#ControlValve', '#controlvalve', 3],
  wantedContent: ['剖面演示'],
  excludedContent: ['DIY'],
  confidence: 'very-high',
  evidence: [
    { url: 'https://www.dqsvalve.com/products', note: '产品' },
    { url: 'https://other.com/x', note: '站外' },
    { url: 'https://dqsvalve.com/about', note: '' },
  ],
  ...overrides,
})

describe('normalizeEnterpriseProfile', () => {
  it('清洗文字、列表与 Hashtag，只保留官网依据', () => {
    const content = normalizeEnterpriseProfile(raw(), 'dqsvalve.com')
    expect(content.name).toBe('DQSV')
    expect(content.products).toEqual([{ name: '控制阀', category: '阀门', description: '调节' }])
    expect(content.applications).toEqual(['油气', '核电'])
    expect(content.keywords).toEqual(['control valve', '控制阀'])
    expect(content.hashtags).toEqual(['#industrialvalve', '#ControlValve'])
    expect(content.confidence).toBe(PersonaConfidence.LOW)
    expect(content.evidence).toEqual([
      { url: 'https://www.dqsvalve.com/products', note: '产品' },
      { url: 'https://dqsvalve.com/about', note: '（Agent 未说明）' },
    ])
  })

  it('没有官网依据、产品或关键词时抛出 EnterpriseOutputError', () => {
    expect(() =>
      normalizeEnterpriseProfile(
        raw({ evidence: [{ url: 'https://x.com', note: 'a' }] }),
        'dqsvalve.com',
      ),
    ).toThrow(EnterpriseOutputError)
    expect(() => normalizeEnterpriseProfile(raw({ products: [] }), 'dqsvalve.com')).toThrow(
      EnterpriseOutputError,
    )
    expect(() => normalizeEnterpriseProfile(raw({ keywords: [] }), 'dqsvalve.com')).toThrow(
      EnterpriseOutputError,
    )
    expect(() => normalizeEnterpriseProfile('text', 'dqsvalve.com')).toThrow('不是 JSON 对象')
    // 缺少字段按空值处理，报告具体缺什么
    expect(() => normalizeEnterpriseProfile({ name: 'x' }, 'dqsvalve.com')).toThrow(
      '没有引用该官网的页面',
    )
  })
})
