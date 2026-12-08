/**
 * @file 队列错误工具
 * @description 把外部能力的“不可重试”标记映射到 BullMQ：不可重试的 IntegrationError 转为 UnrecoverableError，使任务直接失败而不是按 attempts 重试；并判断一次失败是否为最终失败。
 */
import { type Job, UnrecoverableError } from 'bullmq'
import { IntegrationError } from '@integrations/integration.error'

export function toQueueError(error: unknown): unknown {
  if (error instanceof IntegrationError && !error.retryable)
    return new UnrecoverableError(error.message)
  return error
}

/** UnrecoverableError 不会再重试，此时 attemptsMade 小于 attempts 也是最终失败 */
export function isFinalFailure(job: Job, error: Error): boolean {
  return error.name === UnrecoverableError.name || job.attemptsMade >= (job.opts.attempts ?? 1)
}
