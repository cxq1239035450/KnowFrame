/**
 * @file 队列与任务名称
 * @description 集中定义 BullMQ 队列名和任务名，避免魔法字符串。
 */

export const QueueName = {
  INTEL: 'intel',
  VIDEO: 'video',
} as const
export type QueueName = (typeof QueueName)[keyof typeof QueueName]

export const JobName = {
  INTEL_COLLECT: 'collect',
  VIDEO_PRODUCE: 'produce',
} as const
export type JobName = (typeof JobName)[keyof typeof JobName]
