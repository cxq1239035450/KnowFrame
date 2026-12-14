/**
 * @file 镜头队列中断恢复
 * @description 仅在 worker 内按企业巡检已经失去活跃队列任务的生成记录（支持仅生成素材与自动合成任务）。仅允许复用、查单、下载已有素材，任何新增提交都交给用户重新确认；同一任务连续自动恢复达到上限后熔断，防止外部异常卡单无限递增轮次。
 */
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { LessThan, type Repository } from 'typeorm'
import {
  VideoClipPlanAction as Action,
  VideoGenerationStatus,
  type VideoClipPlan,
} from '@knowframe/shared'
import { WorkspaceDirectoryService } from '@common/workspace/workspace-directory'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { QueueName } from '@enums/queue.enum'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoGenerationService } from '../studio/video-generation.service'
import {
  LIVE_JOB_STATES,
  RENDER_OPERATION,
  STUDIO_STEP,
  studioJobId,
  type StudioRenderJobData,
} from '../studio/video-studio.jobs'

export const MAX_AUTO_CLIP_RECOVERIES = 2

export function safeRecovery(plan: VideoClipPlan): boolean {
  return (
    plan.items.length > 0 &&
    plan.items.every(
      item =>
        item.clipId &&
        (item.action === Action.REUSE ||
          item.action === Action.RESUME ||
          item.action === Action.UNKNOWN),
    )
  )
}

@Injectable()
export class ClipRecoveryService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ClipRecoveryService.name)
  private readonly recoveryAttempts = new Map<string, { lastAttempt: number; count: number }>()
  private timer?: NodeJS.Timeout
  private busy = false

  constructor(
    private readonly workspaces: WorkspaceDirectoryService,
    @InjectRepository(VideoGenerationEntity)
    private readonly generations: Repository<VideoGenerationEntity>,
    @InjectQueue(QueueName.VIDEO_CLIPS) private readonly queue: Queue<StudioRenderJobData>,
    private readonly studio: VideoGenerationService,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.sweep(), 60000)
    this.timer.unref()
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer)
  }

  async sweep(): Promise<void> {
    if (this.busy) return
    this.busy = true
    try {
      for (const workspaceId of await this.workspaces.listIds()) {
        await runInWorkspace(workspaceId, async () => {
          const rows = await this.generations.find({
            where: {
              status: VideoGenerationStatus.RENDERING,
              updatedAt: LessThan(new Date(Date.now() - 90000)),
            },
            select: { id: true, attempt: true },
          })
          for (const { id, attempt } of rows) {
            try {
              const job = await this.queue.getJob(studioJobId(id, STUDIO_STEP.RENDER, attempt))
              if (
                !job ||
                job.data.workspaceId !== workspaceId ||
                job.data.operation === RENDER_OPERATION.COMPOSE ||
                LIVE_JOB_STATES.has(await job.getState())
              )
                continue
              const key = `${workspaceId}:${id}`
              const prev = this.recoveryAttempts.get(key)
              // 用户人工重新提交使 attempt 跨出连续恢复区间时重置计数
              const count = prev && attempt <= prev.lastAttempt + 1 ? prev.count : 0
              if (count >= MAX_AUTO_CLIP_RECOVERIES) {
                this.logger.warn({
                  msg: '镜头自动恢复已达上限，等待人工核对重试',
                  generationId: id,
                  attempt,
                  recoveries: count,
                })
                continue
              }
              const recovery = {
                ...(job.data.autoEdit && { autoEdit: job.data.autoEdit }),
                attempt,
                approvedNewShotIndices: [],
                regenerateClipIds: [],
              }
              const plan = await this.studio.previewClips(id, recovery)
              if (!safeRecovery(plan)) continue
              const clipsOnly = job.data.operation === RENDER_OPERATION.CLIPS
              await this.studio.render(id, recovery, clipsOnly)
              this.recoveryAttempts.set(key, { lastAttempt: attempt + 1, count: count + 1 })
              this.logger.log({ msg: '恢复镜头查单与下载', generationId: id, attempt, clipsOnly })
            } catch {
              this.logger.warn({ msg: '暂无法恢复镜头，请检查任务状态', generationId: id, attempt })
            }
          }
        }).catch(() => this.logger.warn({ msg: '工作空间镜头巡检未完成', workspaceId }))
      }
    } catch {
      this.logger.warn({ msg: '镜头恢复巡检不可用' })
    } finally {
      this.busy = false
    }
  }
}
