/**
 * @file 视频外贸预设测试样例
 * @description 供视频工作室外贸预设相关单元测试共用的企业画像内容样例与外贸预设配置构造函数，不依赖外部服务或数据库。
 */
import {
  type EnterpriseProfileContent,
  PersonaConfidence,
  resolveVideoTradeOptions,
  type VideoTradeOptions,
  type VideoTradeOptionsInput,
} from '@knowframe/shared'

export const PROFILE_ID = '55555555-5555-4555-8555-555555555555'

export function tradeProfileSample(): EnterpriseProfileContent {
  return {
    name: 'DQSV',
    summary: '工业阀门制造商，服务油气与化工行业。',
    industry: '工业阀门制造',
    products: [{ name: '控制阀', category: '阀门', description: '高压差工况调节' }],
    applications: ['油气', '化工'],
    targetCustomers: ['EPC 采购经理', '工厂设备工程师'],
    sellingPoints: ['选型支持', '出厂测试'],
    markets: ['中东'],
    keywords: ['control valve'],
    hashtags: ['#controlvalve'],
    wantedContent: ['工厂加工与压力测试'],
    excludedContent: ['家装 DIY'],
    confidence: PersonaConfidence.MEDIUM,
    evidence: [{ url: 'https://example.com/products', note: '产品列表' }],
  }
}

export function tradeOptions(input: VideoTradeOptionsInput): VideoTradeOptions {
  return resolveVideoTradeOptions(input)
}
