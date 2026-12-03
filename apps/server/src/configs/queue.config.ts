/**
 * @file 队列默认配置
 * @description 定义 BullMQ 任务的默认重试、退避与保留策略。
 */
import type { JobsOptions } from 'bullmq'

const DAY_SECONDS = 24 * 60 * 60

export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  // 保留已完成任务一段时间，使相同 jobId 的重复投递被去重
  removeOnComplete: { age: 7 * DAY_SECONDS, count: 1_000 },
  removeOnFail: { age: 30 * DAY_SECONDS },
}
