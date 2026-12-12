/**
 * @file 镜头生成队列处理器
 * @description 独立执行外部素材生成与合成；付费提交不自动重试，恢复时复用数据库中的素材任务。
 */
import { Processor } from '@nestjs/bullmq'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { toQueueError } from '@utils/queue-error.util'
import { VideoStudioJobService } from '../studio/video-studio-job.service'
import type { StudioRenderJobData, StudioJobResult } from '../studio/video-studio.jobs'

@Processor(QueueName.VIDEO_CLIPS, { concurrency: 1 })
export class VideoClipProcessor extends WorkspaceWorkerHost<
  Job<StudioRenderJobData>,
  StudioJobResult
> {
  constructor(private readonly studio: VideoStudioJobService) {
    super()
  }
  protected async handle(job: Job<StudioRenderJobData>): Promise<StudioJobResult> {
    if (job.name !== JobName.STUDIO_RENDER) throw new UnrecoverableError('未知镜头生成任务')
    try {
      return await this.studio.runRender(
        job.data,
        job.id ?? `${job.data.generationId}-render-${job.data.attempt}`,
      )
    } catch (error) {
      throw toQueueError(error)
    }
  }
}
