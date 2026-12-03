/**
 * @file 情报服务
 * @description 对外提供情报资料查询，以及向采集队列下发采集任务（以 taskId 作为幂等 jobId）。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import type { IntelItem, IntelListQuery, PageResult } from '@knowframe/shared'
import { JobName, QueueName } from '@enums/queue.enum'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { IntelItemEntity } from './entities/intel-item.entity'
import { toIntelItemView } from './intel.mapper'
import type { IntelCollectJobData } from './intel.types'

@Injectable()
export class IntelService {
  constructor(
    @InjectRepository(IntelItemEntity)
    private readonly intelRepository: Repository<IntelItemEntity>,
    @InjectQueue(QueueName.INTEL)
    private readonly intelQueue: Queue<IntelCollectJobData>,
  ) {}

  async list(query: IntelListQuery): Promise<PageResult<IntelItem>> {
    const [items, total] = await this.intelRepository.findAndCount({
      where: {
        ...(query.sourceType && { sourceType: query.sourceType }),
        ...(query.taskId && { taskId: query.taskId }),
      },
      order: { createdAt: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(items.map(toIntelItemView), total, query)
  }

  /** 重复下发同一任务的采集会被队列按 jobId 去重 */
  async dispatchCollect(data: IntelCollectJobData): Promise<void> {
    await this.intelQueue.add(JobName.INTEL_COLLECT, data, { jobId: `${data.taskId}-collect` })
  }
}
