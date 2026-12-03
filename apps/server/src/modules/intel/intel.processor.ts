/**
 * @file 采集队列处理器
 * @description 消费 intel 队列执行采集；重试耗尽后发出采集失败事件。只在 worker 中注册。
 */
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import type { Job } from 'bullmq'
import { QueueName } from '@enums/queue.enum'
import { IntelCollectService } from './intel-collect.service'
import { IntelEvent, type IntelCollectCompletedEvent, type IntelCollectFailedEvent } from './intel.events'
import type { IntelCollectJobData } from './intel.types'

@Processor(QueueName.INTEL)
export class IntelCollectProcessor extends WorkerHost {
  private readonly logger = new Logger(IntelCollectProcessor.name)

  constructor(
    private readonly collectService: IntelCollectService,
    private readonly events: EventEmitter2,
  ) {
    super()
  }

  process(job: Job<IntelCollectJobData>): Promise<IntelCollectCompletedEvent> {
    return this.collectService.collect(job.data)
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<IntelCollectJobData> | undefined, error: Error): Promise<void> {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return
    this.logger.error({ msg: '采集重试耗尽', taskId: job.data.taskId, reason: error.message })
    const event: IntelCollectFailedEvent = { taskId: job.data.taskId, reason: error.message }
    await this.events.emitAsync(IntelEvent.COLLECT_FAILED, event)
  }
}
