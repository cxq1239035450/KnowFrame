/**
 * @file 行业采集配置服务测试
 * @description 验证由企业画像生成行业采集配置建议、创建并回写关联，保留已有关联配置的冲突与失效关联可重建行为，空画像内容的防御性错误处理，定时设置的修改、合并后完整性校验与下一次执行时间，以及软删除（列表与详情不再返回、解除画像关联、可同名重建）与关联历史数据的统计。
 */
import {
  type EnterpriseProfileContent,
  ErrorCode,
  IntelScheduleFrequency,
  PersonaConfidence,
} from '@knowframe/shared'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { IntelAudiencePersonaEntity } from '../entities/intel-audience-persona.entity'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelItemEntity } from '../entities/intel-item.entity'
import type { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import { IntelTopicService } from '../topics/intel-topic.service'
import { topicRow } from './intel.fixtures'

interface HistoryRepositories {
  collections: InMemoryRepository<IntelCollectionEntity>
  items: InMemoryRepository<IntelItemEntity>
  videos: InMemoryRepository<IntelSocialVideoEntity>
  personas: InMemoryRepository<IntelAudiencePersonaEntity>
}

function historyRepositories(): HistoryRepositories {
  return {
    collections: new InMemoryRepository<IntelCollectionEntity>(),
    items: new InMemoryRepository<IntelItemEntity>(),
    videos: new InMemoryRepository<IntelSocialVideoEntity>(),
    personas: new InMemoryRepository<IntelAudiencePersonaEntity>(),
  }
}

function createService(
  topics: InMemoryRepository<IntelTopicEntity>,
  enterpriseProfiles: unknown,
  schedule: unknown,
  history: HistoryRepositories = historyRepositories(),
): IntelTopicService {
  return new IntelTopicService(
    topics as never,
    enterpriseProfiles as never,
    schedule as never,
    history.collections as never,
    history.items as never,
    history.videos as never,
    history.personas as never,
  )
}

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
    service = createService(topics, enterpriseProfiles, { nextRunOf: () => null })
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

  it('画像建议创建的配置默认每天 08:00 定时采集两类内容', async () => {
    const created = await service.createFromProfile(
      'profile-1',
      await service.topicSuggestionFromProfile('profile-1'),
    )
    expect(created).toMatchObject({
      scheduleFrequency: IntelScheduleFrequency.DAILY,
      scheduleTimes: ['08:00'],
      collectNews: true,
      collectSocial: true,
      nextScheduledAt: null,
    })
  })

  it('画像内容意外为空时返回 409', async () => {
    enterpriseProfiles.resolveContentForPrompt.mockResolvedValue(null)
    await expect(service.topicSuggestionFromProfile('profile-1')).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
  })
})

describe('IntelTopicService 定时设置', () => {
  let topics: InMemoryRepository<IntelTopicEntity>
  let nextRunOf: jest.Mock
  let service: IntelTopicService

  beforeEach(() => {
    topics = new InMemoryRepository<IntelTopicEntity>()
    nextRunOf = jest.fn(() => new Date('2026-01-02T00:00:00.000Z'))
    service = createService(topics, {}, { nextRunOf })
  })

  it('修改定时设置并返回下一次执行时间', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    const updated = await service.update(topic.id, {
      scheduleFrequency: IntelScheduleFrequency.WEEKLY,
      scheduleWeekdays: [1, 3],
      scheduleTimes: ['09:30', '18:00'],
      collectNews: false,
    })
    expect(updated).toMatchObject({
      scheduleFrequency: IntelScheduleFrequency.WEEKLY,
      scheduleWeekdays: [1, 3],
      scheduleTimes: ['09:30', '18:00'],
      collectNews: false,
      collectSocial: true,
      nextScheduledAt: '2026-01-02T00:00:00.000Z',
    })
    expect(nextRunOf).toHaveBeenLastCalledWith(
      expect.objectContaining({ scheduleTimes: ['09:30', '18:00'] }),
    )
  })

  it('合并后的定时设置不完整时返回 409，不写入', async () => {
    const topic = topics.seed(topicRow('户外储能', { collectSocial: false }))
    await expect(service.update(topic.id, { collectNews: false })).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
      message: '定时采集请至少选择一种采集内容',
    })
    await expect(
      service.update(topic.id, {
        scheduleFrequency: IntelScheduleFrequency.WEEKLY,
        scheduleWeekdays: [],
      }),
    ).rejects.toMatchObject({ message: '每周执行时请至少选择一天' })
    expect(topics.rows.get(topic.id)).toMatchObject({
      collectNews: true,
      scheduleFrequency: IntelScheduleFrequency.DAILY,
    })
  })

  it('改为仅手动时不检查执行时间与采集内容', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    const updated = await service.update(topic.id, {
      scheduleFrequency: IntelScheduleFrequency.MANUAL,
      scheduleTimes: [],
      collectNews: false,
      collectSocial: false,
    })
    expect(updated).toMatchObject({ scheduleFrequency: 'manual', scheduleTimes: [] })
  })
})

describe('IntelTopicService 删除', () => {
  let topics: InMemoryRepository<IntelTopicEntity>
  let history: HistoryRepositories
  let detachTopic: jest.Mock
  let service: IntelTopicService

  beforeEach(() => {
    topics = new InMemoryRepository<IntelTopicEntity>()
    history = historyRepositories()
    detachTopic = jest.fn(async () => 1)
    service = createService(topics, { detachTopic }, { nextRunOf: () => null }, history)
  })

  it('统计关联的批次、资讯、爆款内容与画像，不含其他配置的数据', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    const other = topics.seed(topicRow('美妆'))
    history.collections.seed({ topicId: topic.id })
    history.collections.seed({ topicId: topic.id })
    history.collections.seed({ topicId: other.id })
    history.items.seed({ topicId: topic.id })
    history.videos.seed({ topicId: topic.id })
    history.videos.seed({ topicId: null })
    expect(await service.usage(topic.id)).toEqual({
      collectionCount: 2,
      newsItemCount: 1,
      socialVideoCount: 1,
      personaCount: 0,
    })
  })

  it('软删除后列表、详情与统计不再返回，历史数据保留并解除画像关联', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    const kept = topics.seed(topicRow('美妆'))
    history.collections.seed({ topicId: topic.id })

    await service.remove(topic.id)

    expect(topics.rows.get(topic.id)?.deletedAt).toBeInstanceOf(Date)
    expect(detachTopic).toHaveBeenCalledWith(topic.id)
    expect((await service.list({ page: 1, pageSize: 20 })).items.map(item => item.id)).toEqual([
      kept.id,
    ])
    await expect(service.get(topic.id)).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
    await expect(service.usage(topic.id)).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    expect(history.collections.all()).toHaveLength(1)
  })

  it('重复删除或修改已删除的配置返回 404', async () => {
    const topic = topics.seed(topicRow('户外储能'))
    await service.remove(topic.id)
    await expect(service.remove(topic.id)).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    await expect(service.update(topic.id, { enabled: false })).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    expect(detachTopic).toHaveBeenCalledTimes(1)
  })

  it('删除后可以用同样的名称重建', async () => {
    const topic = topics.seed(topicRow('户外储能', { nameKey: '户外储能' }))
    await expect(
      service.create({ ...topicRow('户外储能'), name: '户外储能' } as never),
    ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
    await service.remove(topic.id)
    const recreated = await service.create({ ...topicRow('户外储能'), name: '户外储能' } as never)
    expect(recreated.id).not.toBe(topic.id)
    expect(recreated.name).toBe('户外储能')
  })
})
