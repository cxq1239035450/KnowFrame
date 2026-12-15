/**
 * @file 成片合成队列处理器
 * @description 执行用户提交的剪辑合成（本机 FFmpeg），与外部镜头生成分开排队，避免合成等待长时间的镜头任务；自动剪辑仍在镜头任务内完成。单并发执行，失败不自动重试。
 */
import { Processor } from '@nestjs/bullmq'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { toQueueError } from '@utils/queue-error.util'
import { VideoStudioJobService } from './video-studio-job.service'
import {
  RENDER_OPERATION,
  type StudioRenderJobData,
  type StudioJobResult,
} from './video-studio.jobs'

@Processor(QueueName.VIDEO_COMPOSE, { concurrency: 1 })
export class VideoComposeProcessor extends WorkspaceWorkerHost<
  Job<StudioRenderJobData>,
  StudioJobResult
> {
  constructor(private readonly studio: VideoStudioJobService) {
    super()
  }
  protected async handle(job: Job<StudioRenderJobData>): Promise<StudioJobResult> {
    if (job.name !== JobName.STUDIO_RENDER || job.data.operation !== RENDER_OPERATION.COMPOSE)
      throw new UnrecoverableError('未知合成任务')
    try {
      return await this.studio.runRender(
        job.data,
        job.id ?? `${job.data.generationId}-compose-${job.data.attempt}`,
      )
    } catch (error) {
      throw toQueueError(error)
    }
  }
}
