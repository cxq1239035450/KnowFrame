/**
 * @file 视频模块事件
 * @description 定义制作完成与失败的领域事件名称及负载，供编排模块订阅。
 */
import type { VideoDeliverable } from '@knowframe/shared'

export const VideoEvent = {
  PRODUCE_COMPLETED: 'video.produce.completed',
  PRODUCE_FAILED: 'video.produce.failed',
} as const

export interface VideoProduceCompletedEvent {
  taskId: string
  round: number
  deliverable: VideoDeliverable
}

export interface VideoProduceFailedEvent {
  taskId: string
  round: number
  reason: string
}
