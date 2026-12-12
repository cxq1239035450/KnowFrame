/**
 * @file 行业采集配置服务测试
 * @description 验证由企业画像生成行业采集配置建议、创建并回写关联，保留已有关联配置的冲突与失效关联可重建行为，以及空画像内容的防御性错误处理。
 */
import { type EnterpriseProfileContent, ErrorCode, PersonaConfidence } from '@knowframe/shared'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import { IntelTopicService } from '../topics/intel-topic.service'

const profileContent: EnterpriseProfileContent = {
  name: 'DQSV',
  summary: '工业阀门制造商，服务油气、核电与化工行业。',
  industry: '工业阀门制造',
  products: [{ name: '控制阀', category: '阀门', description: '高压差工况调节' }],
  applications: ['油气', '核电', '化工'],
  targetCustomers: ['EPC 采购经理', '工厂设备工程师'],
  sellingPoints: ['选型支持', '出厂测试'],
  markets: ['中东'],
  keywords: ['control valve', '控制阀', 'slurry valve'],
  hashtags: ['#industrialvalve', '#controlvalve'],
  wantedContent: ['阀门剖面与工作原理演示'],
  excludedContent: ['家装水管维修 DIY'],
  confidence: PersonaConfidence.MEDIUM,
  evidence: [{ url: 'https://dqsvalve.com/products', note: '产品列表' }],
}

describe('IntelTopicService 企业画像配置', () => {
  let topics: InMemoryRepository<IntelTopicEntity>
  let enterpriseProfiles: {
    resolveContentForPrompt: jest.Mock
    getLinkedTopicId: jest.Mock
    attachTopic: jest.Mock
  }
  let service: IntelTopicService

  beforeEach(() => {
    topics = new InMemoryRepository<IntelTopicEntity>()
    enterpriseProfiles = {
      resolveContentForPrompt: jest.fn(async () => profileContent),
      getLinkedTopicId: jest.fn(async () => null),
      attachTopic: jest.fn(async () => undefined),
    }
    service = new IntelTopicService(topics as never, enterpriseProfiles as never)
  })

  it('由画像生成配置建议', async () => {
    const suggestion = await service.topicSuggestionFromProfile('profile-1')
    expect(enterpriseProfiles.resolveContentForPrompt).toHaveBeenCalledWith('profile-1')
    expect(suggestion).toMatchObject({
      name: 'DQSV 行业',
      keywords: ['control valve', '控制阀', 'slurry valve'],
      hashtags: ['#industrialvalve', '#controlvalve'],
    })
    expect(topics.all()).toHaveLength(0)
  })

  it('创建并关联配置；已有关联仍存在时冲突，失效后允许重建', async () => {
    const suggestion = await service.topicSuggestionFromProfile('profile-1')
    const created = await service.createFromProfile('profile-1', suggestion)
    expect(enterpriseProfiles.attachTopic).toHaveBeenLastCalledWith('profile-1', created.id)
    expect(topics.rows.get(created.id)).toMatchObject({ name: 'DQSV 行业' })

    enterpriseProfiles.getLinkedTopicId.mockResolvedValue(created.id)
    await expect(service.createFromProfile('profile-1', suggestion)).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
      message: '该企业画像已创建过行业采集配置',
    })
    expect(topics.all()).toHaveLength(1)

    await topics.delete({ id: created.id })
    const recreated = await service.createFromProfile('profile-1', suggestion)
    expect(recreated.id).not.toBe(created.id)
    expect(enterpriseProfiles.attachTopic).toHaveBeenLastCalledWith('profile-1', recreated.id)
  })

  it('画像内容意外为空时返回 409', async () => {
    enterpriseProfiles.resolveContentForPrompt.mockResolvedValue(null)
    await expect(service.topicSuggestionFromProfile('profile-1')).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
  })
})
