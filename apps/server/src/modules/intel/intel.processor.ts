/**
 * @file 情报队列处理器
 * @description 消费 intel 队列，按任务名分派采集、bot 校验、用户画像推断、爆款规律总结与每日定时采集；不可重试的外部错误直接判定失败。最终失败时：采集任务把批次标记为 failed；校验任务记录校验失败；画像任务把画像标记为 failed；总结任务把批次的总结标记为 failed；定时采集只记录日志（当天已创建的批次不受影响，下一次定时照常运行）。只在 worker 中注册。
 */
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { type Job, UnrecoverableError } from 'bullmq'
import { JobName, QueueName } from '@enums/queue.enum'
import { isFinalFailure, toQueueError } from '@utils/queue-error.util'
import { IntelCollectService } from './intel-collect.service'
import type {
  IntelCollectJobData,
  IntelCollectJobResult,
  IntelPersonaJobData,
  IntelPersonaJobResult,
  IntelReviewJobData,
  IntelReviewJobResult,
  IntelScheduleJobData,
  IntelScheduleJobResult,
  IntelSummaryJobData,
  IntelSummaryJobResult,
} from './intel.types'
import { AudiencePersonaService } from './personas/audience-persona.service'
import { IntelReviewService } from './review/intel-review.service'
import { IntelScheduleService } from './schedule/intel-schedule.service'
import { TrendSummaryService } from './summaries/trend-summary.service'

type IntelJob = Job<
  | IntelCollectJobData
  | IntelReviewJobData
  | IntelPersonaJobData
  | IntelSummaryJobData
  | IntelScheduleJobData
>
type IntelJobResult =
  | IntelCollectJobResult
  | IntelReviewJobResult
  | IntelPersonaJobResult
  | IntelSummaryJobResult
  | IntelScheduleJobResult

const isCollectJob = (job: IntelJob): job is Job<IntelCollectJobData> =>
  job.name === JobName.INTEL_COLLECT

const isReviewJob = (job: IntelJob): job is Job<IntelReviewJobData> =>
  job.name === JobName.INTEL_REVIEW

const isPersonaJob = (job: IntelJob): job is Job<IntelPersonaJobData> =>
  job.name === JobName.INTEL_PERSONA

const isSummaryJob = (job: IntelJob): job is Job<IntelSummaryJobData> =>
  job.name === JobName.INTEL_SUMMARY

const isScheduleJob = (job: IntelJob): job is Job<IntelScheduleJobData> =>
  job.name === JobName.INTEL_SCHEDULE

@Processor(QueueName.INTEL)
export class IntelProcessor extends WorkerHost {
  private readonly logger = new Logger(IntelProcessor.name)

  constructor(
    private readonly collectService: IntelCollectService,
    private readonly reviewService: IntelReviewService,
    private readonly personaService: AudiencePersonaService,
    private readonly scheduleService: IntelScheduleService,
    private readonly summaryService: TrendSummaryService,
  ) {
    super()
  }

  async process(job: IntelJob): Promise<IntelJobResult> {
    try {
      if (isCollectJob(job)) {
        // 采集批次上线前投递的旧任务没有批次可记录，直接判定失败
        if (!job.data.collectionId) throw new UnrecoverableError('采集任务缺少 collectionId')
        return await this.collectService.collect(job.data)
      }
      if (isReviewJob(job)) return await this.reviewService.review(job.data)
      if (isPersonaJob(job)) return await this.personaService.run(job.data)
      if (isSummaryJob(job)) return await this.summaryService.run(job.data)
      // 按任务创建时间而不是执行时间取日期，跨零点的重试仍归入同一天
      if (isScheduleJob(job)) return await this.scheduleService.run(new Date(job.timestamp))
    } catch (error) {
      throw toQueueError(error)
    }
    throw new UnrecoverableError(`未知的 intel 任务：${job.name}`)
  }

  @OnWorkerEvent('failed')
  async onFailed(job: IntelJob | undefined, error: Error): Promise<void> {
    if (!job || !isFinalFailure(job, error)) return
    this.logger.error({
      msg: 'intel 任务重试耗尽',
      job: job.name,
      jobId: job.id,
      reason: error.message,
    })
    if (isReviewJob(job)) {
      await this.reviewService.markFailed(job.data, error)
      return
    }
    if (isPersonaJob(job)) {
      await this.personaService.markFailed(job.data, error)
      return
    }
    if (isSummaryJob(job)) {
      await this.summaryService.markFailed(job.data, error)
      return
    }
    if (isCollectJob(job) && job.data.collectionId) {
      await this.collectService.markFailed(job.data, error)
    }
  }
}
