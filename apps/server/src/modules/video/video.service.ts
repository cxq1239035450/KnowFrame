/**
 * @file 视频服务
 * @description 向制作队列下发任务；以 taskId 与轮次作为幂等 jobId，重复下发同一轮会被去重。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { JobName, QueueName } from '@enums/queue.enum'
import type { VideoProduceJobData } from './video.types'

@Injectable()
export class VideoService {
  constructor(@InjectQueue(QueueName.VIDEO) private readonly videoQueue: Queue<VideoProduceJobData>) {}

  async dispatchProduce(data: VideoProduceJobData): Promise<void> {
    await this.videoQueue.add(JobName.VIDEO_PRODUCE, data, { jobId: `${data.taskId}-produce-${data.round}` })
  }
}
