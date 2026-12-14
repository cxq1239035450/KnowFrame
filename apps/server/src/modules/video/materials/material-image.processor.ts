/**
 * @file 素材图生成队列处理器
 * @description 消费 video-material-images 队列（单并发，避免多个本机 Agent 同时生图争抢资源）：首次生成交给素材图生成执行服务，继续优化交给继续优化执行服务；不可重试的外部错误转为 UnrecoverableError。需求与版本的失败状态由执行服务记录。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { toQueueError } from '@utils/queue-error.util'
import { MaterialImageJobService, type MaterialImageJobResult } from './material-image-job.service'
import {
  type MaterialImageJobData,
  materialImageJobId,
  type MaterialRefineJobData,
  materialRefineJobId,
} from './material-need.jobs'
import {
  MaterialRefineJobService,
  type MaterialRefineJobResult,
} from './material-refine-job.service'

type MaterialImageQueueJob = Job<MaterialImageJobData> | Job<MaterialRefineJobData>

@Processor(QueueName.VIDEO_MATERIAL_IMAGES, { concurrency: 1 })
export class MaterialImageProcessor extends WorkspaceWorkerHost<
  MaterialImageQueueJob,
  MaterialImageJobResult | MaterialRefineJobResult
> {
  constructor(
    private readonly jobService: MaterialImageJobService,
    private readonly refineService: MaterialRefineJobService,
  ) {
    super()
  }

  protected async handle(
    job: MaterialImageQueueJob,
  ): Promise<MaterialImageJobResult | MaterialRefineJobResult> {
    try {
      if (job.name === JobName.MATERIAL_IMAGE_GENERATE) {
        const data = job.data as MaterialImageJobData
        return await this.jobService.run(
          data,
          job.id ?? materialImageJobId(data.needId, data.attempt),
        )
      }
      if (job.name === JobName.MATERIAL_IMAGE_REFINE) {
        const data = job.data as MaterialRefineJobData
        return await this.refineService.run(
          data,
          job.id ?? materialRefineJobId(data.needId, data.version),
        )
      }
    } catch (error) {
      throw toQueueError(error)
    }
    throw new UnrecoverableError(`未知的 video-material-images 任务：${job.name}`)
  }
}
