/**
 * @file 视频工作室任务状态服务
 * @description worker 侧读取与回写生成任务步骤状态：只放行状态与 attempt 都与队列任务一致的生成任务，失败时带前置状态条件标记失败，并在脚本步骤失败时发布脚本落定事件。不执行任何生成步骤。
 */
import { Injectable, Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { VideoGenerationStatus } from '@knowframe/shared'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoEvent, type VideoScriptSettledEvent } from '../video.events'
import {
  STEP_FAILED_STAGE,
  STEP_RUNNING_STATUS,
  STUDIO_STEP,
  type StudioStep,
  toErrorMessage,
} from './video-studio.jobs'

@Injectable()
export class VideoStudioJobStateService {
  private readonly logger = new Logger(VideoStudioJobStateService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    private readonly events: EventEmitter2,
  ) {}

  /** 生成任务已被重新提交（attempt 变化）或已离开执行中状态时，返回 undefined 表示任务过期 */
  async loadCurrent(
    step: StudioStep,
    generationId: string,
    attempt: number,
  ): Promise<VideoGenerationEntity | undefined> {
    const generation = await this.generationRepository.findOne({ where: { id: generationId } })
    if (generation?.status === STEP_RUNNING_STATUS[step] && generation.attempt === attempt) {
      return generation
    }
    this.logger.warn({
      msg: '跳过过期的视频工作室任务',
      generationId,
      step,
      attempt,
      currentAttempt: generation?.attempt,
      currentStatus: generation?.status,
    })
    return undefined
  }

  async markFailed(
    step: StudioStep,
    generationId: string,
    attempt: number,
    error: unknown,
    notifySettled = true,
  ): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '视频工作室任务失败', generationId, step, attempt, reason: message })
    try {
      const update = await this.generationRepository.update(
        { id: generationId, status: STEP_RUNNING_STATUS[step], attempt },
        {
          status: VideoGenerationStatus.FAILED,
          failedStage: STEP_FAILED_STAGE[step],
          error: message,
        },
      )
      if (update.affected && step === STUDIO_STEP.SCRIPT && notifySettled) {
        const event: VideoScriptSettledEvent = { generationId, error: message }
        this.events.emit(VideoEvent.SCRIPT_SETTLED, event)
      }
    } catch (bookkeeping) {
      // 原始错误对排查更有用，记录状态失败只写日志
      this.logger.error({
        msg: '记录视频工作室任务失败状态时出错',
        generationId,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
