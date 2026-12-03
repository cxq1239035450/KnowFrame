/**
 * @file 采集执行服务测试
 * @description 验证采集流程只保存新资料、全部资料交给知识库入库，并在完成后发出事件。
 */
import { EventEmitter2 } from '@nestjs/event-emitter'
import { MockCrawlerAdapter } from '@integrations/crawler/adapters/mock.adapter'
import { IntelCollectorService } from '../collectors/intel-collector.service'
import { IntelCollectService } from '../intel-collect.service'
import { IntelEvent } from '../intel.events'
import { contentHashOf } from '../pipeline/dedupe'
import { cleanText } from '../pipeline/clean'

describe('IntelCollectService', () => {
  let insertedValues: unknown[]
  let repository: { find: jest.Mock; createQueryBuilder: jest.Mock }
  let ingest: { ingestSources: jest.Mock }
  let events: EventEmitter2
  let service: IntelCollectService

  beforeEach(() => {
    insertedValues = []
    const builder = {
      insert: () => builder,
      into: () => builder,
      values: (values: unknown[]) => {
        insertedValues.push(...values)
        return builder
      },
      orIgnore: () => builder,
      execute: jest.fn().mockResolvedValue({}),
    }
    repository = { find: jest.fn().mockResolvedValue([]), createQueryBuilder: jest.fn(() => builder) }
    ingest = { ingestSources: jest.fn().mockResolvedValue(0) }
    events = new EventEmitter2()
    service = new IntelCollectService(
      new IntelCollectorService(new MockCrawlerAdapter()),
      repository as never,
      ingest as never,
      events,
    )
  })

  it('采集三类来源、去重后保存并入库，最后发出完成事件', async () => {
    const listener = jest.fn()
    events.on(IntelEvent.COLLECT_COMPLETED, listener)

    const result = await service.collect({ taskId: 'task-1', keywords: ['手表'] })

    // 3 类来源 × 每类 3 条，其中每类最后一条与第一条重复
    expect(result).toEqual({ taskId: 'task-1', itemCount: 6, newItemCount: 6 })
    expect(insertedValues).toHaveLength(6)
    expect(ingest.ingestSources).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ title: expect.any(String) })]))
    expect(ingest.ingestSources.mock.calls[0][0]).toHaveLength(6)
    expect(listener).toHaveBeenCalledWith(result)
  })

  it('重试时跳过已保存的资料，但仍交给知识库做幂等入库', async () => {
    const docs = await new MockCrawlerAdapter().search({ keywords: ['手表'], sourceType: 'industry', limit: 3 })
    repository.find.mockResolvedValue([{ contentHash: contentHashOf(cleanText(docs[0]!.rawContent)) }])

    const result = await service.collect({ taskId: 'task-1', keywords: ['手表'] })

    expect(result.newItemCount).toBe(5)
    expect(insertedValues).toHaveLength(5)
    expect(ingest.ingestSources.mock.calls[0][0]).toHaveLength(6)
  })
})
