/**
 * @file 制作队列处理器
 * @description 消费 video 队列执行制作，完成后发出制作完成事件；重试耗尽后发出失败事件。只在 worker 中注册。
 */
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import type { Job } from 'bullmq'
import { QueueName } from '@enums/queue.enum'
import { VideoProductionService } from './production/video-production.service'
import { VideoEvent, type VideoProduceCompletedEvent, type VideoProduceFailedEvent } from './video.events'
import type { VideoProduceJobData } from './video.types'

@Processor(QueueName.VIDEO)
export class VideoProduceProcessor extends WorkerHost {
  private readonly logger = new Logger(VideoProduceProcessor.name)

  constructor(
    private readonly productionService: VideoProductionService,
    private readonly events: EventEmitter2,
  ) {
    super()
  }

  async process(job: Job<VideoProduceJobData>): Promise<{ videoKey: string; score: number }> {
    const deliverable = await this.productionService.produce(job.data)
    const event: VideoProduceCompletedEvent = { taskId: job.data.taskId, round: job.data.round, deliverable }
    await this.events.emitAsync(VideoEvent.PRODUCE_COMPLETED, event)
    return { videoKey: deliverable.videoKey, score: deliverable.qc.score }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<VideoProduceJobData> | undefined, error: Error): Promise<void> {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return
    this.logger.error({ msg: '制作重试耗尽', taskId: job.data.taskId, round: job.data.round, reason: error.message })
    const event: VideoProduceFailedEvent = { taskId: job.data.taskId, round: job.data.round, reason: error.message }
    await this.events.emitAsync(VideoEvent.PRODUCE_FAILED, event)
  }
}
