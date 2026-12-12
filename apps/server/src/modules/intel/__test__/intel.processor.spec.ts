/**
 * @file 情报队列处理器测试
 * @description 验证按任务名分派采集、校验、用户画像推断、爆款规律总结与每日定时采集（日期取 cron 计划触发时刻 prevMillis，缺失时取创建时间加延迟），缺少批次 id 的旧任务直接失败，只有最终失败才标记批次，以及校验、画像、总结最终失败时分别交给对应服务标记。
 */
import { UnrecoverableError, type Job } from 'bullmq'
import { IntelProcessor, scheduledFireTime } from '../intel.processor'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'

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

  const collectData = {
    workspaceId: WORKSPACE_ID,
    collectionId: 'c1',
    keywords: ['a'],
    sourceTypes: [],
  }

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
    const data = { workspaceId: WORKSPACE_ID, collectionId: 'c1', attempt: 2 }
    await processor.process(jobOf('intel-summary', data) as never)
    expect(summary.run).toHaveBeenCalledWith(data)

    await processor.onFailed(jobOf('intel-summary', data, 1) as never, new Error('x'))
    expect(summary.markFailed).not.toHaveBeenCalled()
    await processor.onFailed(jobOf('intel-summary', data) as never, new Error('x'))
    expect(summary.markFailed).toHaveBeenCalledWith(data, expect.any(Error))
    expect(collect.markFailed).not.toHaveBeenCalled()
  })

  it('分派用户画像推断与每日定时采集，定时采集的日期取 cron 计划触发时刻', async () => {
    // 调度器在前一天 08:00 执行时创建下一轮任务：timestamp 是前一天，prevMillis 才是当天
    const createdAt = FIRED_AT - 24 * 60 * 60 * 1000
    const scheduled = {
      ...jobOf('intel-schedule', {}),
      timestamp: createdAt,
      opts: { attempts: 3, delay: FIRED_AT - createdAt, prevMillis: FIRED_AT },
    } as unknown as Job
    await processor.process(
      jobOf('intel-persona', { workspaceId: WORKSPACE_ID, personaId: 'p1' }) as never,
    )
    await processor.process(scheduled as never)
    expect(persona.run).toHaveBeenCalledWith({ workspaceId: WORKSPACE_ID, personaId: 'p1' })
    expect(schedule.run).toHaveBeenCalledWith(new Date(FIRED_AT))
  })

  it('计划触发时刻缺失时取创建时间加延迟', () => {
    expect(scheduledFireTime({ timestamp: FIRED_AT - 1000, opts: { delay: 1000 } } as Job)).toEqual(
      new Date(FIRED_AT),
    )
    expect(scheduledFireTime({ timestamp: FIRED_AT, opts: {} } as Job)).toEqual(new Date(FIRED_AT))
  })

  it('画像最终失败时标记画像，不标记采集批次', async () => {
    await processor.onFailed(
      jobOf('intel-persona', { workspaceId: WORKSPACE_ID, personaId: 'p1' }) as never,
      new Error('x'),
    )
    expect(persona.markFailed).toHaveBeenCalledWith(
      { workspaceId: WORKSPACE_ID, personaId: 'p1' },
      expect.any(Error),
    )
    expect(collect.markFailed).not.toHaveBeenCalled()
  })

  it('按任务名分派采集与校验', async () => {
    await processor.process(jobOf('collect', collectData) as never)
    await processor.process(
      jobOf('intel-review', { workspaceId: WORKSPACE_ID, collectionId: 'c1', attempt: 1 }) as never,
    )
    expect(collect.collect).toHaveBeenCalledWith(collectData)
    expect(review.review).toHaveBeenCalledWith({
      workspaceId: WORKSPACE_ID,
      collectionId: 'c1',
      attempt: 1,
    })
  })

  it('缺少批次 id 的旧采集任务直接判定为不可重试', async () => {
    await expect(
      processor.process(jobOf('collect', { workspaceId: WORKSPACE_ID, keywords: [] }) as never),
    ).rejects.toBeInstanceOf(UnrecoverableError)
  })

  it('采集最终失败时标记批次，未耗尽重试时不处理', async () => {
    await processor.onFailed(jobOf('collect', collectData, 1) as never, new Error('timeout'))
    expect(collect.markFailed).not.toHaveBeenCalled()

    await processor.onFailed(jobOf('collect', collectData) as never, new Error('timeout'))
    expect(collect.markFailed).toHaveBeenCalledWith(collectData, expect.any(Error))
  })

  it('缺少批次 id 的旧采集任务最终失败时不标记批次', async () => {
    await processor.onFailed(
      jobOf('collect', { workspaceId: WORKSPACE_ID, keywords: [] }) as never,
      new Error('x'),
    )
    expect(collect.markFailed).not.toHaveBeenCalled()
  })

  it('校验最终失败交给校验服务记录', async () => {
    await processor.onFailed(
      jobOf('intel-review', { workspaceId: WORKSPACE_ID, collectionId: 'c1', attempt: 1 }) as never,
      new Error('bot down'),
    )
    expect(review.markFailed).toHaveBeenCalledWith(
      { workspaceId: WORKSPACE_ID, collectionId: 'c1', attempt: 1 },
      expect.any(Error),
    )
  })
})
