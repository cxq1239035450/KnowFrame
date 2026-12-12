/**
 * @file 首页助手队列处理器
 * @description 消费 assistant 队列中的回答任务（并发 2，Agent 回答耗时长）；不可重试的外部错误转为 UnrecoverableError。只在 worker 中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { toQueueError } from '@utils/queue-error.util'
import { AssistantReplyService } from './assistant-reply.service'
import {
  type AssistantReplyJobData,
  assistantReplyJobId,
  type AssistantReplyJobResult,
} from './assistant.jobs'

@Processor(QueueName.ASSISTANT, { concurrency: 2 })
export class AssistantProcessor extends WorkspaceWorkerHost<
  Job<AssistantReplyJobData>,
  AssistantReplyJobResult
> {
  constructor(private readonly replyService: AssistantReplyService) {
    super()
  }

  protected async handle(job: Job<AssistantReplyJobData>): Promise<AssistantReplyJobResult> {
    if (job.name !== JobName.ASSISTANT_REPLY) {
      throw new UnrecoverableError(`未知的 assistant 任务：${job.name}`)
    }
    const jobId = job.id ?? assistantReplyJobId(job.data.messageId, job.data.attempt)
    try {
      return await this.replyService.run(job.data, jobId)
    } catch (error) {
      throw toQueueError(error)
    }
  }
}
