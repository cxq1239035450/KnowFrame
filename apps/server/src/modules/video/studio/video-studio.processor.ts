/**
 * @file 视频工作室队列处理器
 * @description 消费 video-studio 队列，按任务名分派脚本与渲染两步（单并发执行，避免本机 Agent 与渲染进程争抢资源）；不可重试的外部错误转为 UnrecoverableError。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { toQueueError } from '@utils/queue-error.util'
import { VideoStudioJobService } from './video-studio-job.service'
import type { StudioJobData, StudioJobResult } from './video-studio.jobs'

@Processor(QueueName.VIDEO_STUDIO, { concurrency: 1 })
export class VideoStudioProcessor extends WorkspaceWorkerHost<Job<StudioJobData>, StudioJobResult> {
  constructor(private readonly jobService: VideoStudioJobService) {
    super()
  }

  protected async handle(job: Job<StudioJobData>): Promise<StudioJobResult> {
    const jobId = job.id ?? `${job.name}-${job.data.generationId}-${job.data.attempt}`
    try {
      if (job.name === JobName.STUDIO_SCRIPT) {
        return await this.jobService.runScript(job.data, jobId)
      }
      if (job.name === JobName.STUDIO_RENDER) {
        return await this.jobService.runRender(job.data, jobId)
      }
    } catch (error) {
      throw toQueueError(error)
    }
    throw new UnrecoverableError(`未知的 video-studio 任务：${job.name}`)
  }
}
