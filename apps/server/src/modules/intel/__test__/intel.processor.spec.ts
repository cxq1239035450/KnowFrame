/**
 * @file 情报队列处理器测试
 * @description 验证按任务名分派采集、校验、用户画像推断、爆款规律总结与每日定时采集（日期取任务创建时间），缺少批次 id 的旧任务直接失败，只有最终失败才标记批次，以及校验、画像、总结最终失败时分别交给对应服务标记。
 */
import { UnrecoverableError, type Job } from 'bullmq'
import { IntelProcessor } from '../intel.processor'

const FIRED_AT = Date.parse('2026-01-01T00:00:00.000Z')

const jobOf = (name: string, data: object, attemptsMade = 3): Job =>
  ({
    name,
    id: 'job-1',
    data,
    attemptsMade,
    timestamp: FIRED_AT,
    opts: { attempts: 3 },
  }) as unknown as Job

describe('IntelProcessor', () => {
  let collect: { collect: jest.Mock; markFailed: jest.Mock }
  let review: { review: jest.Mock; markFailed: jest.Mock }
  let persona: { run: jest.Mock; markFailed: jest.Mock }
  let schedule: { run: jest.Mock }
  let summary: { run: jest.Mock; markFailed: jest.Mock }
  let processor: IntelProcessor

  const collectData = { collectionId: 'c1', keywords: ['a'], sourceTypes: [] }

  beforeEach(() => {
    collect = { collect: jest.fn().mockResolvedValue({}), markFailed: jest.fn() }
    review = { review: jest.fn().mockResolvedValue({}), markFailed: jest.fn() }
    persona = { run: jest.fn().mockResolvedValue({}), markFailed: jest.fn() }
    schedule = { run: jest.fn().mockResolvedValue({}) }
    summary = { run: jest.fn().mockResolvedValue({}), markFailed: jest.fn() }
    processor = new IntelProcessor(
      collect as never,
      review as never,
      persona as never,
      schedule as never,
      summary as never,
    )
  })

  it('分派爆款规律总结，最终失败时标记总结', async () => {
    const data = { collectionId: 'c1', attempt: 2 }
    await processor.process(jobOf('intel-summary', data) as never)
    expect(summary.run).toHaveBeenCalledWith(data)

    await processor.onFailed(jobOf('intel-summary', data, 1) as never, new Error('x'))
    expect(summary.markFailed).not.toHaveBeenCalled()
    await processor.onFailed(jobOf('intel-summary', data) as never, new Error('x'))
    expect(summary.markFailed).toHaveBeenCalledWith(data, expect.any(Error))
    expect(collect.markFailed).not.toHaveBeenCalled()
  })

  it('分派用户画像推断与每日定时采集，定时采集的日期取任务创建时间', async () => {
    await processor.process(jobOf('intel-persona', { personaId: 'p1' }) as never)
    await processor.process(jobOf('intel-schedule', {}) as never)
    expect(persona.run).toHaveBeenCalledWith({ personaId: 'p1' })
    expect(schedule.run).toHaveBeenCalledWith(new Date(FIRED_AT))
  })

  it('画像最终失败时标记画像，不标记采集批次', async () => {
    await processor.onFailed(jobOf('intel-persona', { personaId: 'p1' }) as never, new Error('x'))
    expect(persona.markFailed).toHaveBeenCalledWith({ personaId: 'p1' }, expect.any(Error))
    expect(collect.markFailed).not.toHaveBeenCalled()
  })

  it('按任务名分派采集与校验', async () => {
    await processor.process(jobOf('collect', collectData) as never)
    await processor.process(jobOf('intel-review', { collectionId: 'c1', attempt: 1 }) as never)
    expect(collect.collect).toHaveBeenCalledWith(collectData)
    expect(review.review).toHaveBeenCalledWith({ collectionId: 'c1', attempt: 1 })
  })

  it('缺少批次 id 的旧采集任务直接判定为不可重试', async () => {
    await expect(
      processor.process(jobOf('collect', { keywords: [] }) as never),
    ).rejects.toBeInstanceOf(UnrecoverableError)
  })

  it('采集最终失败时标记批次，未耗尽重试时不处理', async () => {
    await processor.onFailed(jobOf('collect', collectData, 1) as never, new Error('timeout'))
    expect(collect.markFailed).not.toHaveBeenCalled()

    await processor.onFailed(jobOf('collect', collectData) as never, new Error('timeout'))
    expect(collect.markFailed).toHaveBeenCalledWith(collectData, expect.any(Error))
  })

  it('缺少批次 id 的旧采集任务最终失败时不标记批次', async () => {
    await processor.onFailed(jobOf('collect', { keywords: [] }) as never, new Error('x'))
    expect(collect.markFailed).not.toHaveBeenCalled()
  })

  it('校验最终失败交给校验服务记录', async () => {
    await processor.onFailed(
      jobOf('intel-review', { collectionId: 'c1', attempt: 1 }) as never,
      new Error('bot down'),
    )
    expect(review.markFailed).toHaveBeenCalledWith(
      { collectionId: 'c1', attempt: 1 },
      expect.any(Error),
    )
  })
})
