/**
 * @file 视频 bot 校验队列处理器
 * @description 消费 video-review 队列，按任务名分派脚本校验、视频分析校验与审核经验整理；校验在外部 bot 中执行、整理交给 Agent，允许少量并发，与本机的渲染、抽帧队列互不阻塞。重试耗尽（或不可重试）后把对应校验或整理记录标记为 failed。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { isFinalFailure, toQueueError } from '@utils/queue-error.util'
import { VideoAnalysisReviewService } from '../analysis/video-analysis-review.service'
import { VideoReviewLessonService } from '../review-lessons/video-review-lesson.service'
import { VideoScriptReviewService } from '../studio/video-script-review.service'
import { toErrorMessage } from '../studio/video-studio.jobs'
import type {
  AnalysisReviewJobData,
  ReviewLessonJobData,
  ScriptReviewJobData,
  VideoReviewJobData,
  VideoReviewJobResult,
} from './video-review.jobs'

export const VIDEO_REVIEW_CONCURRENCY = 2

type ReviewJob = Job<VideoReviewJobData>

const isScriptReview = (job: ReviewJob): job is Job<ScriptReviewJobData> =>
  job.name === JobName.STUDIO_SCRIPT_REVIEW

const isAnalysisReview = (job: ReviewJob): job is Job<AnalysisReviewJobData> =>
  job.name === JobName.ANALYSIS_REVIEW

const isReviewLesson = (job: ReviewJob): job is Job<ReviewLessonJobData> =>
  job.name === JobName.REVIEW_LESSONS_SUMMARIZE

@Processor(QueueName.VIDEO_REVIEW, { concurrency: VIDEO_REVIEW_CONCURRENCY })
export class VideoReviewProcessor extends WorkspaceWorkerHost<ReviewJob, VideoReviewJobResult> {
  private readonly logger = new Logger(VideoReviewProcessor.name)

  constructor(
    private readonly scriptReview: VideoScriptReviewService,
    private readonly analysisReview: VideoAnalysisReviewService,
    private readonly reviewLessons: VideoReviewLessonService,
  ) {
    super()
  }

  protected async handle(job: ReviewJob): Promise<VideoReviewJobResult> {
    const jobId = job.id ?? `${job.name}-${JSON.stringify(job.data)}`
    try {
      if (isScriptReview(job)) return await this.scriptReview.run(job.data, jobId)
      if (isAnalysisReview(job)) return await this.analysisReview.run(job.data, jobId)
      if (isReviewLesson(job)) return await this.reviewLessons.run(job.data, jobId)
    } catch (error) {
      throw toQueueError(error)
    }
    throw new UnrecoverableError(`未知的 video-review 任务：${job.name}`)
  }

  protected override async handleFailure(job: ReviewJob, error: Error): Promise<void> {
    if (!isFinalFailure(job, error)) return
    try {
      if (isScriptReview(job)) await this.scriptReview.markFailed(job.data, error)
      else if (isAnalysisReview(job)) await this.analysisReview.markFailed(job.data, error)
      else if (isReviewLesson(job)) await this.reviewLessons.markFailed(job.data, error)
    } catch (bookkeeping) {
      this.logger.error({
        msg: '记录 bot 校验失败状态时出错',
        jobId: job.id,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
