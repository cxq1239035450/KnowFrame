/**
 * @file 视频发布队列处理器
 * @description 消费 video-publish 队列中的发布任务（允许少量并发，发布在外部平台执行）；不可重试的外部错误转为 UnrecoverableError，重试耗尽或不可重试时把发布记录标记为 failed。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { isFinalFailure, toQueueError } from '@utils/queue-error.util'
import { toErrorMessage } from '@utils/queue-job.util'
import { VideoPublicationJobService } from './video-publication-job.service'
import { type PublishJobData, publishJobId, type PublishJobResult } from './video-publication.jobs'

export const VIDEO_PUBLISH_CONCURRENCY = 3

@Processor(QueueName.VIDEO_PUBLISH, { concurrency: VIDEO_PUBLISH_CONCURRENCY })
export class VideoPublicationProcessor extends WorkspaceWorkerHost<
  Job<PublishJobData>,
  PublishJobResult
> {
  private readonly logger = new Logger(VideoPublicationProcessor.name)

  constructor(private readonly jobService: VideoPublicationJobService) {
    super()
  }

  protected async handle(job: Job<PublishJobData>): Promise<PublishJobResult> {
    if (job.name !== JobName.PUBLICATION_PUBLISH) {
      throw new UnrecoverableError(`未知的 video-publish 任务：${job.name}`)
    }
    const jobId = job.id ?? publishJobId(job.data.publicationId, job.data.attempt)
    try {
      return await this.jobService.run(job.data, jobId)
    } catch (error) {
      throw toQueueError(error)
    }
  }

  protected override async handleFailure(job: Job<PublishJobData>, error: Error): Promise<void> {
    if (job.name !== JobName.PUBLICATION_PUBLISH || !isFinalFailure(job, error)) return
    try {
      await this.jobService.markFailed(job.data, error)
    } catch (bookkeeping) {
      this.logger.error({
        msg: '记录发布失败状态时出错',
        jobId: job.id,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
