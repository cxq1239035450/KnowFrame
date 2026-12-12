/**
 * @file Wiki 任务下发服务
 * @description 向 knowledge 队列下发作品发布任务并对外导出。原调用方（任务编排的审核通过流程）已移除，当前没有调用方，保留供后续接入作品归档时使用。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Queue } from 'bullmq'
import { workspaceJob } from '@common/workspace/workspace-job'
import type { Env } from '@configs/env.config'
import { JobName, QueueName } from '@enums/queue.enum'
import type { WikiPublishJobData } from '../knowledge.types'

@Injectable()
export class KnowledgeWikiService {
  private readonly publishEnabled: boolean

  constructor(
    @InjectQueue(QueueName.KNOWLEDGE) private readonly queue: Queue<WikiPublishJobData>,
    config: ConfigService<Env, true>,
  ) {
    this.publishEnabled = config.get('WIKI_PUBLISH_ENABLED', { infer: true })
  }

  /** 以任务 id 作为幂等 jobId，同一作品只发布一次 */
  async dispatchPublish(input: WikiPublishJobData): Promise<void> {
    if (!this.publishEnabled) return
    await this.queue.add(JobName.WIKI_PUBLISH, workspaceJob(input), {
      jobId: `${input.taskId}-wiki-publish`,
    })
  }
}
