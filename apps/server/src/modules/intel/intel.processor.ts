/**
 * @file 情报队列处理器
 * @description 消费 intel 队列，按任务名分派采集、bot 校验、用户画像推断、爆款规律总结与定时采集检查（到期判断取计划触发时刻，而不是延迟任务的创建时间）；不可重试的外部错误直接判定失败。采集一次耗时较长，worker 重启导致的 stalled 多容忍几次（Agent 运行按幂等键复用）。最终失败时：采集任务把批次标记为 failed（爆款内容批次已边采边写入内容时按已有内容结束采集）；校验任务记录校验失败；画像任务把画像标记为 failed；总结任务把批次的总结标记为 failed；定时采集检查只记录日志（已创建的批次不受影响，下一分钟的检查在补跑窗口内重新派发）。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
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

export const INTEL_MAX_STALLED_COUNT = 5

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

/**
 * 定时检查任务的计划触发时刻。BullMQ 的 job scheduler 提前创建下一轮延迟任务，job.timestamp 是创建时间
 * （上一轮执行或应用启动时）；opts.prevMillis 才是计划时刻，到期判断以它为准，任务排队延迟不影响结果。
 */
export function scheduledFireTime(job: Pick<Job, 'timestamp' | 'opts'>): Date {
  const planned = job.opts.prevMillis
  if (typeof planned === 'number' && planned > 0) return new Date(planned)
  return new Date(job.timestamp + (job.opts.delay ?? 0))
}

// 采集一次要跑十几分钟，开发时 worker 热重载或进程被杀都会让任务 stalled；Agent 运行按幂等键复用，
// 多容忍几次 stalled 让任务回到队列继续等同一次运行的结果，而不是直接判定失败
@Processor(QueueName.INTEL, { maxStalledCount: INTEL_MAX_STALLED_COUNT })
export class IntelProcessor extends WorkspaceWorkerHost<IntelJob, IntelJobResult> {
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

  /** 只有全局定时器不携带企业，定时服务逐个进入企业后才读写业务数据。 */
  protected override isGlobalJob(job: IntelJob): boolean {
    return isScheduleJob(job)
  }

  protected async handle(job: IntelJob): Promise<IntelJobResult> {
    try {
      if (isCollectJob(job)) {
        // 采集批次上线前投递的旧任务没有批次可记录，直接判定失败
        if (!job.data.collectionId) throw new UnrecoverableError('采集任务缺少 collectionId')
        return await this.collectService.collect(job.data)
      }
      if (isReviewJob(job)) return await this.reviewService.review(job.data)
      if (isPersonaJob(job)) return await this.personaService.run(job.data)
      if (isSummaryJob(job)) return await this.summaryService.run(job.data)
      if (isScheduleJob(job)) return await this.scheduleService.run(scheduledFireTime(job))
    } catch (error) {
      throw toQueueError(error)
    }
    throw new UnrecoverableError(`未知的 intel 任务：${job.name}`)
  }

  protected override async handleFailure(job: IntelJob, error: Error): Promise<void> {
    if (!isFinalFailure(job, error)) return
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
