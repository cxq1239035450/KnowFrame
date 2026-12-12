/**
 * @file 视频分析队列处理器
 * @description 消费 video-analysis 队列中的分析任务（单并发执行，抽帧与 Agent 分析都较重）；不可重试的外部错误转为 UnrecoverableError。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { toQueueError } from '@utils/queue-error.util'
import { VideoAnalysisJobService } from './video-analysis-job.service'
import type { AnalysisRunJobData, AnalysisRunJobResult } from './video-analysis.jobs'

@Processor(QueueName.VIDEO_ANALYSIS, { concurrency: 1 })
export class VideoAnalysisProcessor extends WorkspaceWorkerHost<
  Job<AnalysisRunJobData>,
  AnalysisRunJobResult
> {
  constructor(private readonly jobService: VideoAnalysisJobService) {
    super()
  }

  protected async handle(job: Job<AnalysisRunJobData>): Promise<AnalysisRunJobResult> {
    if (job.name !== JobName.ANALYSIS_RUN) {
      throw new UnrecoverableError(`未知的 video-analysis 任务：${job.name}`)
    }
    const jobId = job.id ?? `${job.data.analysisId}-run-${job.data.attempt}`
    try {
      return await this.jobService.run(job.data, jobId)
    } catch (error) {
      throw toQueueError(error)
    }
  }
}
