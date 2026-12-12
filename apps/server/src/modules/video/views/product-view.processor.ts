/**
 * @file 产品三视图队列处理器
 * @description 消费 video-product-views 队列（单并发，避免多个本机 Agent 同时生图争抢资源）；不可重试的外部错误转为 UnrecoverableError。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { toQueueError } from '@utils/queue-error.util'
import { ProductViewJobService } from './product-view-job.service'
import {
  type ProductViewJobData,
  type ProductViewJobResult,
  productViewJobId,
} from './product-view.jobs'

@Processor(QueueName.VIDEO_PRODUCT_VIEWS, { concurrency: 1 })
export class ProductViewProcessor extends WorkspaceWorkerHost<
  Job<ProductViewJobData>,
  ProductViewJobResult
> {
  constructor(private readonly jobService: ProductViewJobService) {
    super()
  }

  protected async handle(job: Job<ProductViewJobData>): Promise<ProductViewJobResult> {
    if (job.name !== JobName.PRODUCT_VIEWS_GENERATE) {
      throw new UnrecoverableError(`未知的 video-product-views 任务：${job.name}`)
    }
    try {
      return await this.jobService.run(
        job.data,
        job.id ?? productViewJobId(job.data.generationId, job.data.round),
      )
    } catch (error) {
      throw toQueueError(error)
    }
  }
}
