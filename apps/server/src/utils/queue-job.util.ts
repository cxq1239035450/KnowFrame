/**
 * @file 队列任务运行状态工具
 * @description 判断 BullMQ 任务是否仍在排队或执行（用于区分“执行中”与“已中断”），并把任意错误转为长度受限、可落库的错误信息。
 */
import type { JobState } from 'bullmq'

/** 队列任务处于这些状态时，业务对象视为仍在执行中 */
export const LIVE_JOB_STATES: ReadonlySet<JobState | 'unknown'> = new Set<JobState | 'unknown'>([
  'waiting',
  'active',
  'delayed',
  'prioritized',
  'waiting-children',
])

export function isLiveJobState(state: JobState | 'unknown'): boolean {
  return LIVE_JOB_STATES.has(state)
}

const MAX_ERROR_LENGTH = 1000

export function toErrorMessage(error: unknown, prefix = ''): string {
  const raw = error instanceof Error ? error.message : String(error)
  return `${prefix}${raw || 'unknown error'}`.slice(0, MAX_ERROR_LENGTH)
}
