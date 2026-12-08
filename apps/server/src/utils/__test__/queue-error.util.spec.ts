/**
 * @file 队列错误工具测试
 * @description 验证不可重试的外部错误转为 UnrecoverableError，以及最终失败的判断。
 */
import type { Job } from 'bullmq'
import { UnrecoverableError } from 'bullmq'
import { IntegrationError } from '@integrations/integration.error'
import { isFinalFailure, toQueueError } from '../queue-error.util'

const job = (attemptsMade: number, attempts = 3): Job =>
  ({ attemptsMade, opts: { attempts } }) as Job

describe('toQueueError', () => {
  it('不可重试的 IntegrationError 转为 UnrecoverableError 并保留原因', () => {
    const converted = toQueueError(new IntegrationError('wiki', 'Wiki.js 拒绝访问', false))
    expect(converted).toBeInstanceOf(UnrecoverableError)
    expect((converted as Error).message).toBe('Wiki.js 拒绝访问')
  })

  it('可重试的错误与其他错误原样返回', () => {
    const retryable = new IntegrationError('wiki', '超时', true)
    const other = new Error('boom')
    expect(toQueueError(retryable)).toBe(retryable)
    expect(toQueueError(other)).toBe(other)
  })
})

describe('isFinalFailure', () => {
  it('还有剩余次数时不是最终失败', () => {
    expect(isFinalFailure(job(1), new Error('x'))).toBe(false)
  })

  it('次数耗尽或不可恢复错误为最终失败', () => {
    expect(isFinalFailure(job(3), new Error('x'))).toBe(true)
    expect(isFinalFailure(job(1), new UnrecoverableError('x'))).toBe(true)
  })
})
