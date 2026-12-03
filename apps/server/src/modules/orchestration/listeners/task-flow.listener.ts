/**
 * @file 任务流程监听器
 * @description 订阅情报与视频模块的领域事件并交给调度服务推进任务；不吞掉错误，使队列任务失败后重试。
 */
import { Injectable } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'
import {
  IntelEvent,
  type IntelCollectCompletedEvent,
  type IntelCollectFailedEvent,
} from '@modules/intel/intel.events'
import {
  VideoEvent,
  type VideoProduceCompletedEvent,
  type VideoProduceFailedEvent,
} from '@modules/video/video.events'
import { TaskSchedulerService } from '../scheduler/task-scheduler.service'

const LISTENER_OPTIONS = { suppressErrors: false } as const

@Injectable()
export class TaskFlowListener {
  constructor(private readonly scheduler: TaskSchedulerService) {}

  @OnEvent(IntelEvent.COLLECT_COMPLETED, LISTENER_OPTIONS)
  onCollectCompleted(event: IntelCollectCompletedEvent): Promise<void> {
    return this.scheduler.handleCollectCompleted(event)
  }

  @OnEvent(IntelEvent.COLLECT_FAILED, LISTENER_OPTIONS)
  onCollectFailed(event: IntelCollectFailedEvent): Promise<void> {
    return this.scheduler.handleCollectFailed(event)
  }

  @OnEvent(VideoEvent.PRODUCE_COMPLETED, LISTENER_OPTIONS)
  onProduceCompleted(event: VideoProduceCompletedEvent): Promise<void> {
    return this.scheduler.handleProduceCompleted(event)
  }

  @OnEvent(VideoEvent.PRODUCE_FAILED, LISTENER_OPTIONS)
  onProduceFailed(event: VideoProduceFailedEvent): Promise<void> {
    return this.scheduler.handleProduceFailed(event)
  }
}
