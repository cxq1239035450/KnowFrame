/**
 * @file 视频工作室任务运行状态
 * @description 使用当前轮次的队列状态判断任务能否修改：脚本走 video-studio，镜头走 video-clips，手工合成走 video-compose，自动合成沿用本轮镜头队列任务。退出或中断的任务可继续处理。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { VideoGenerationStatus } from '@knowframe/shared'
import { QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import {
  LIVE_JOB_STATES,
  STUDIO_STEP,
  runningStepOf,
  studioJobId,
  type StudioJobData,
  type StudioStep,
} from './video-studio.jobs'

@Injectable()
export class VideoStudioActivityService {
  constructor(
    @InjectQueue(QueueName.VIDEO_STUDIO) private readonly studioQueue: Queue<StudioJobData>,
    @InjectQueue(QueueName.VIDEO_CLIPS) private readonly clipQueue: Queue<StudioJobData>,
    @InjectQueue(QueueName.VIDEO_COMPOSE) private readonly composeQueue: Queue<StudioJobData>,
  ) {}

  queueOf(step: StudioStep): Queue<StudioJobData> {
    if (step === STUDIO_STEP.SCRIPT) return this.studioQueue
    return step === STUDIO_STEP.COMPOSE ? this.composeQueue : this.clipQueue
  }

  async runtimeOf(
    generation: VideoGenerationEntity,
  ): Promise<{ running: boolean; interrupted: boolean }> {
    const step = runningStepOf(generation.status)
    if (!step) {
      // 创建后、首次提交前进程退出时，数据库仍为 pending，也应允许用户重试写稿。
      return { running: false, interrupted: generation.status === VideoGenerationStatus.PENDING }
    }
    const state = await this.queueOf(step).getJobState(
      studioJobId(generation.id, step, generation.attempt),
    )
    // 自动剪辑沿用生成任务编号，手工合成另有编号，轮次相同才视为仍在执行。
    const running =
      LIVE_JOB_STATES.has(state) ||
      (step === STUDIO_STEP.COMPOSE &&
        state === 'unknown' &&
        LIVE_JOB_STATES.has(
          await this.clipQueue.getJobState(
            studioJobId(generation.id, STUDIO_STEP.RENDER, generation.attempt),
          ),
        ))
    return { running, interrupted: !running }
  }

  async assertIdle(generation: VideoGenerationEntity): Promise<void> {
    if ((await this.runtimeOf(generation)).running)
      throw BusinessException.invalidState('该生成任务正在进行中，请稍后再试')
  }
}
