/**
 * @file 企业画像队列处理器
 * @description 消费 enterprise 队列中的画像生成任务；不可重试的外部错误直接判定失败，最终失败时只标记次数一致且仍在生成中的画像。Agent 调用耗时长，并发数较小，只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { isFinalFailure, toQueueError } from '@utils/queue-error.util'
import type { EnterpriseProfileJobData, EnterpriseProfileJobResult } from './enterprise.types'
import { EnterpriseProfileService } from './profiles/enterprise-profile.service'

type EnterpriseJob = Job<EnterpriseProfileJobData>

const isProfileJob = (job: EnterpriseJob): boolean => job.name === JobName.ENTERPRISE_PROFILE

/** 同时执行的画像生成任务数 */
export const ENTERPRISE_CONCURRENCY = 2

@Processor(QueueName.ENTERPRISE, { concurrency: ENTERPRISE_CONCURRENCY })
export class EnterpriseProcessor extends WorkspaceWorkerHost<
  EnterpriseJob,
  EnterpriseProfileJobResult
> {
  private readonly logger = new Logger(EnterpriseProcessor.name)

  constructor(private readonly profileService: EnterpriseProfileService) {
    super()
  }

  protected async handle(job: EnterpriseJob): Promise<EnterpriseProfileJobResult> {
    try {
      if (isProfileJob(job)) return await this.profileService.run(job.data)
    } catch (error) {
      throw toQueueError(error)
    }
    throw new UnrecoverableError(`未知的 enterprise 任务：${job.name}`)
  }

  protected override async handleFailure(job: EnterpriseJob, error: Error): Promise<void> {
    if (!isFinalFailure(job, error)) return
    this.logger.error({
      msg: 'enterprise 任务重试耗尽',
      job: job.name,
      jobId: job.id,
      reason: error.message,
    })
    if (isProfileJob(job)) await this.profileService.markFailed(job.data, error)
  }
}
