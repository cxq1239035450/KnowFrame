/**
 * @file 知识库队列处理器
 * @description 消费 knowledge 队列：执行作品发布与入库候选评估；不可重试的外部错误直接判定失败。最终失败后记录错误日志（发布失败不影响已完成的归档），评估任务另把候选标记为 failed。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import type { UpsertWikiPageResult } from '@integrations/wiki/wiki.port'
import { JobName, QueueName } from '@enums/queue.enum'
import { isFinalFailure, toQueueError } from '@utils/queue-error.util'
import {
  KnowledgeCandidateAssessService,
  type KnowledgeAssessJobResult,
} from './candidates/knowledge-candidate-assess.service'
import type { KnowledgeAssessJobData, WikiPublishJobData } from './knowledge.types'
import { KnowledgeWikiPublishService } from './wiki/knowledge-wiki-publish.service'

type KnowledgeJob = Job<WikiPublishJobData | KnowledgeAssessJobData>

const isPublishJob = (job: KnowledgeJob): job is Job<WikiPublishJobData> =>
  job.name === JobName.WIKI_PUBLISH

const isAssessJob = (job: KnowledgeJob): job is Job<KnowledgeAssessJobData> =>
  job.name === JobName.KNOWLEDGE_ASSESS

@Processor(QueueName.KNOWLEDGE)
export class KnowledgeProcessor extends WorkspaceWorkerHost<
  KnowledgeJob,
  UpsertWikiPageResult | KnowledgeAssessJobResult
> {
  private readonly logger = new Logger(KnowledgeProcessor.name)

  constructor(
    private readonly publishService: KnowledgeWikiPublishService,
    private readonly assessService: KnowledgeCandidateAssessService,
  ) {
    super()
  }

  protected async handle(
    job: KnowledgeJob,
  ): Promise<UpsertWikiPageResult | KnowledgeAssessJobResult> {
    try {
      if (isAssessJob(job)) return await this.assessService.assess(job.data)
      if (isPublishJob(job)) return await this.publishService.publish(job.data)
    } catch (error) {
      throw toQueueError(error)
    }
    throw new UnrecoverableError(`未知的 knowledge 任务：${job.name}`)
  }

  protected override async handleFailure(job: KnowledgeJob, error: Error): Promise<void> {
    if (!isFinalFailure(job, error)) return
    this.logger.error({
      msg: 'knowledge 任务重试耗尽',
      job: job.name,
      jobId: job.id,
      taskId: isPublishJob(job) ? job.data.taskId : undefined,
      reason: error.message,
    })
    if (isAssessJob(job)) await this.assessService.markFailed(job.data, error)
  }
}
