/**
 * @file 企业画像测试样例
 * @description 供企业画像模块单元测试共用的工业阀门企业画像内容、画像实体片段与配置替身，不依赖外部服务或数据库。
 */
import {
  type EnterpriseProfileContent,
  EnterpriseProfileStatus,
  PersonaConfidence,
} from '@knowframe/shared'
import { fakeConfig } from '@utils/__test__/in-memory.fakes'
import type { EnterpriseProfileEntity } from '../entities/enterprise-profile.entity'

export function enterpriseConfig(overrides: Record<string, unknown> = {}): never {
  return fakeConfig({
    ENTERPRISE_PROFILE_TIMEOUT_MS: 900,
    ...overrides,
  }) as never
}

export function profileContent(
  overrides: Partial<EnterpriseProfileContent> = {},
): EnterpriseProfileContent {
  return {
    name: 'DQSV',
    summary: '工业阀门制造商，服务油气、核电与化工行业。',
    industry: '工业阀门制造',
    products: [
      { name: '控制阀', category: '阀门', description: '高压差工况调节' },
      { name: 'V 型球阀', category: '阀门', description: '浆料工况' },
    ],
    applications: ['油气', '核电', '化工'],
    targetCustomers: ['EPC 采购经理', '工厂设备工程师'],
    sellingPoints: ['选型支持', '出厂测试'],
    markets: ['中东'],
    keywords: ['control valve', '控制阀', 'slurry valve'],
    hashtags: ['#industrialvalve', '#controlvalve'],
    wantedContent: ['阀门剖面与工作原理演示', '工厂加工与压力测试'],
    excludedContent: ['家装水管维修 DIY'],
    confidence: PersonaConfidence.MEDIUM,
    evidence: [{ url: 'https://dqsvalve.com/products', note: '产品列表' }],
    ...overrides,
  }
}

export function profileRow(
  overrides: Partial<EnterpriseProfileEntity> = {},
): Partial<EnterpriseProfileEntity> {
  return {
    website: 'https://dqsvalve.com/',
    websiteHost: 'dqsvalve.com',
    note: null,
    status: EnterpriseProfileStatus.COMPLETED,
    attempt: 1,
    content: profileContent(),
    error: null,
    engine: 'mock',
    revision: 1,
    edited: false,
    candidateId: null,
    candidateRevision: null,
    topicId: null,
    ...overrides,
  }
}
