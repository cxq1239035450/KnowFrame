/**
 * @file 镜头生成队列处理器
 * @description 每个 worker 按企业分配镜头生成槽位（含自动剪辑；手工合成走 video-compose 队列），繁忙企业延后让出槽位；付费提交不自动重试，恢复时复用数据库中的素材任务。
 */
import { Processor } from '@nestjs/bullmq'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import { type Job, DelayedError, UnrecoverableError } from 'bullmq'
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
  private readonly active = new Set<string>()
  constructor(
    private readonly studio: VideoStudioJobService,
    private readonly config: ConfigService<Env, true>,
  ) {
    super()
  }
  onApplicationBootstrap(): void {
    this.worker.concurrency = this.config.get('VIDEO_CLIP_WORKERS', { infer: true })
  }
  protected async handle(job: Job<StudioRenderJobData>): Promise<StudioJobResult> {
    if (job.name !== JobName.STUDIO_RENDER) throw new UnrecoverableError('未知镜头生成任务')
    const workspace = currentWorkspaceId()
    if (!workspace) throw new UnrecoverableError('无法核对工作空间')
    if (this.active.has(workspace)) {
      await job.moveToDelayed(Date.now() + 5000, job.token)
      throw new DelayedError()
    }
    this.active.add(workspace)
    try {
      return await this.studio.runRender(
        job.data,
        job.id ?? `${job.data.generationId}-render-${job.data.attempt}`,
      )
    } catch (error) {
      throw toQueueError(error)
    } finally {
      this.active.delete(workspace)
    }
  }
}
