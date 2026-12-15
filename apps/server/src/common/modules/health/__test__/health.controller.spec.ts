/**
 * @file 健康探针测试
 * @description 用数据库与队列替身验证依赖状态、就绪时限与存活探针的独立性。
 */
import type { Queue } from 'bullmq'
import type { DataSource } from 'typeorm'
import { HealthController } from '../health.controller'

function setup() {
  const query = jest.fn().mockResolvedValue([])
  const ping = jest.fn().mockResolvedValue('PONG')
  const queue = { client: Promise.resolve({ runCommand: ping }) }
  const controller = new HealthController(
    { query } as unknown as DataSource,
    queue as unknown as Queue,
  )
  return { controller, query, ping }
}

it('就绪时返回正常状态', async () => {
  const { controller } = setup()
  await expect(controller.ready()).resolves.toEqual({ status: 'ok', database: 'up', redis: 'up' })
})

it('数据库故障时就绪探针返回 503，兼容接口仍正常返回降级状态', async () => {
  const { controller, query } = setup()
  query.mockRejectedValue(new Error('offline'))
  const degraded = { status: 'degraded', database: 'down', redis: 'up' }
  await expect(controller.ready()).rejects.toMatchObject({ status: 503, details: degraded })
  await expect(controller.check()).resolves.toEqual(degraded)
})

it('Redis 超时返回 503，下一次检查可恢复', async () => {
  jest.useFakeTimers()
  try {
    const { controller, ping } = setup()
    ping.mockReturnValueOnce(new Promise(() => {}))
    const failure = expect(controller.ready()).rejects.toMatchObject({
      status: 503,
      details: { status: 'degraded', database: 'up', redis: 'down' },
    })
    await jest.advanceTimersByTimeAsync(2000)
    await failure
    await expect(controller.ready()).resolves.toMatchObject({ status: 'ok' })
  } finally {
    jest.useRealTimers()
  }
})

it('存活探针直接响应', () => {
  const { controller, query, ping } = setup()
  expect(controller.live()).toEqual({ status: 'ok' })
  expect(query).not.toHaveBeenCalled()
  expect(ping).not.toHaveBeenCalled()
})
