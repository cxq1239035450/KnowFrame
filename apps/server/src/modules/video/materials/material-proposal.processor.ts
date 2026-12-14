/**
 * @file 素材需求分析队列处理器
 * @description 消费 video-material-proposals 队列（单并发，避免多个本机 Agent 同时运行争抢资源）；不可重试的外部错误转为 UnrecoverableError。分析失败原因由执行服务记录。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { toQueueError } from '@utils/queue-error.util'
import { type MaterialProposalJobData, materialProposalJobId } from './material-need.jobs'
import {
  MaterialProposalJobService,
  type MaterialProposalJobResult,
} from './material-proposal-job.service'

@Processor(QueueName.VIDEO_MATERIAL_PROPOSALS, { concurrency: 1 })
export class MaterialProposalProcessor extends WorkspaceWorkerHost<
  Job<MaterialProposalJobData>,
  MaterialProposalJobResult
> {
  constructor(private readonly jobService: MaterialProposalJobService) {
    super()
  }

  protected async handle(job: Job<MaterialProposalJobData>): Promise<MaterialProposalJobResult> {
    if (job.name !== JobName.MATERIAL_NEEDS_PROPOSE) {
      throw new UnrecoverableError(`未知的 video-material-proposals 任务：${job.name}`)
    }
    try {
      return await this.jobService.run(
        job.data,
        job.id ?? materialProposalJobId(job.data.generationId, job.data.round),
      )
    } catch (error) {
      throw toQueueError(error)
    }
  }
}
