/**
 * @file 角色设定图队列处理器
 * @description 消费 character-sheets 队列（单并发，避免多个本机 Agent 同时生图争抢资源）；不可重试的外部错误转为 UnrecoverableError，重试耗尽后把本轮设定图标记为失败。只在 asset worker 模块中注册。
 */
import { Processor } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { type Job, UnrecoverableError } from 'bullmq'
import { WorkspaceWorkerHost } from '@common/workspace/workspace-worker'
import { JobName, QueueName } from '@enums/queue.enum'
import { isFinalFailure, toQueueError } from '@utils/queue-error.util'
import { CharacterSheetJobService } from './character-sheet-job.service'
import {
  type CharacterSheetJobData,
  type CharacterSheetJobResult,
  characterSheetJobId,
  errorMessageOf,
} from './character-sheet.jobs'

@Processor(QueueName.CHARACTER_SHEETS, { concurrency: 1 })
export class CharacterSheetProcessor extends WorkspaceWorkerHost<
  Job<CharacterSheetJobData>,
  CharacterSheetJobResult
> {
  private readonly logger = new Logger(CharacterSheetProcessor.name)

  constructor(private readonly jobService: CharacterSheetJobService) {
    super()
  }

  protected async handle(job: Job<CharacterSheetJobData>): Promise<CharacterSheetJobResult> {
    if (job.name !== JobName.CHARACTER_SHEET_GENERATE) {
      throw new UnrecoverableError(`未知的 character-sheets 任务：${job.name}`)
    }
    try {
      return await this.jobService.run(
        job.data,
        job.id ?? characterSheetJobId(job.data.characterId, job.data.round),
      )
    } catch (error) {
      this.logger.warn({
        msg: '角色设定图生成失败',
        characterId: job.data.characterId,
        round: job.data.round,
        attempt: job.attemptsMade + 1,
        reason: errorMessageOf(error),
      })
      throw toQueueError(error)
    }
  }

  protected override async handleFailure(
    job: Job<CharacterSheetJobData>,
    error: Error,
  ): Promise<void> {
    if (job.name !== JobName.CHARACTER_SHEET_GENERATE || !isFinalFailure(job, error)) return
    try {
      await this.jobService.markFailed(job.data, error)
    } catch (bookkeeping) {
      this.logger.error({
        msg: '记录角色设定图失败状态时出错',
        jobId: job.id,
        reason: errorMessageOf(bookkeeping),
      })
    }
  }
}
