/**
 * @file 行业采集配置名称查询测试
 * @description 验证批量读取名称时包含已软删除的配置并标注“（已删除）”、可关闭标注保留原名称，以及未关联或缺失的配置返回 null。
 */
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import { loadTopicNames, topicNameOf } from '../topics/topic-names'
import { topicRow } from './intel.fixtures'

describe('loadTopicNames', () => {
  it('已删除的配置仍返回名称并标注，可关闭标注', async () => {
    const topics = new InMemoryRepository<IntelTopicEntity>()
    const active = topics.seed(topicRow('美妆'))
    const deleted = topics.seed(topicRow('户外储能'))
    await topics.softDelete({ id: deleted.id })

    const names = await loadTopicNames(topics as never, [active.id, deleted.id, null])
    expect(topicNameOf(names, active.id)).toBe('美妆')
    expect(topicNameOf(names, deleted.id)).toBe('户外储能（已删除）')
    expect(topicNameOf(names, null)).toBeNull()
    expect(topicNameOf(names, '00000000-0000-4000-8000-000000000000')).toBeNull()

    const raw = await loadTopicNames(topics as never, [deleted.id], { markDeleted: false })
    expect(topicNameOf(raw, deleted.id)).toBe('户外储能')
  })
})
