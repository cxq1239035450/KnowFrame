/**
 * @file 镜头队列中断恢复
 * @description 仅在 worker 内按企业巡检已经失去活跃队列任务的生成记录（支持仅生成素材与自动合成任务）。仅允许复用、查单、下载已有素材，不安全的计划按轮次结束并交给用户重新确认，原任务已确认跳过生成前审核的恢复时沿用该确认；同一任务连续自动恢复达到上限后熔断，防止外部异常卡单无限递增轮次。另外逐个取回已无执行器跟进的执行中镜头（不论生成任务当前状态），只查单下载、不推进生成任务。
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
import { In, IsNull, LessThan, Not, type Repository } from 'typeorm'
import {
  VideoClipPlanAction as Action,
  VideoClipStatus,
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoClipPlan,
} from '@knowframe/shared'
import { WorkspaceDirectoryService } from '@common/workspace/workspace-directory'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { QueueName } from '@enums/queue.enum'
import { VideoClipEntity } from '../entities/video-clip.entity'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoGenerationService } from '../studio/video-generation.service'
import {
  LIVE_JOB_STATES,
  RENDER_OPERATION,
  STUDIO_STEP,
  studioJobId,
  type StudioRenderJobData,
} from '../studio/video-studio.jobs'
import { VideoClipJobService } from './video-clip-job.service'

export const MAX_AUTO_CLIP_RECOVERIES = 2
/** 执行中的轮询每次查单都会刷新 updatedAt，超过该时长无更新说明已无执行器在跟进 */
const ORPHAN_CLIP_IDLE_MS = 5 * 60_000
const ORPHAN_CLIPS_PER_SWEEP = 20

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
    @InjectRepository(VideoClipEntity) private readonly clips: Repository<VideoClipEntity>,
    private readonly clipJobs: VideoClipJobService,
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
                ...(job.data.skipReview && { skipReview: true }),
                attempt,
                approvedNewShotIndices: [],
                regenerateClipIds: [],
              }
              const plan = await this.studio.previewClips(id, recovery)
              if (!safeRecovery(plan)) {
                const newShotCount = plan.items.filter(
                  item => item.action === Action.CREATE || item.action === Action.REDO,
                ).length
                const error = newShotCount
                  ? '计划有需要新增提交的镜头，请重新确认后渲染'
                  : '计划无法自动恢复，请核对镜头并重新确认后渲染'
                const result = await this.generations.update(
                  { id, attempt, status: VideoGenerationStatus.RENDERING },
                  {
                    status: VideoGenerationStatus.FAILED,
                    failedStage: VideoGenerationStage.VIDEO,
                    error,
                  },
                )
                if (result.affected) {
                  this.recoveryAttempts.delete(key)
                  this.logger.warn({ msg: error, generationId: id, attempt, newShotCount })
                }
                continue
              }
              const clipsOnly = job.data.operation === RENDER_OPERATION.CLIPS
              await this.studio.render(id, recovery, clipsOnly)
              this.recoveryAttempts.set(key, { lastAttempt: attempt + 1, count: count + 1 })
              this.logger.log({ msg: '恢复镜头查单与下载', generationId: id, attempt, clipsOnly })
            } catch {
              this.logger.warn({ msg: '暂无法恢复镜头，请检查任务状态', generationId: id, attempt })
            }
          }
          await this.settleOrphanClips(workspaceId)
        }).catch(() => this.logger.warn({ msg: '工作空间镜头巡检未完成', workspaceId }))
      }
    } catch {
      this.logger.warn({ msg: '镜头恢复巡检不可用' })
    } finally {
      this.busy = false
    }
  }

  /**
   * 渲染任务被中断（进程重启、查单失败耗尽）后，生成任务可能已不在渲染中，镜头却停留在执行中。
   * 这里逐个按原任务号查单并取回已完成的视频，只查询不提交，不产生新费用。
   */
  private async settleOrphanClips(workspaceId: string): Promise<void> {
    const clips = await this.clips.find({
      where: {
        status: In([VideoClipStatus.RUNNING, VideoClipStatus.GENERATED]),
        externalId: Not(IsNull()),
        updatedAt: LessThan(new Date(Date.now() - ORPHAN_CLIP_IDLE_MS)),
      },
      order: { updatedAt: 'ASC' },
      take: ORPHAN_CLIPS_PER_SWEEP,
    })
    for (const clip of clips) {
      try {
        const generation = await this.generations.findOne({
          where: { id: clip.generationId },
          select: { id: true, attempt: true, status: true },
        })
        if (!generation || (await this.hasLiveRender(generation, workspaceId))) continue
        const result = await this.clipJobs.settleOrphan(clip)
        if (result !== 'running')
          this.logger.log({
            msg: result === 'succeeded' ? '已取回中断的镜头结果' : '中断镜头的原任务未成功',
            generationId: clip.generationId,
            clipId: clip.id,
          })
      } catch {
        this.logger.warn({
          msg: '暂无法核对中断镜头',
          generationId: clip.generationId,
          clipId: clip.id,
        })
      }
    }
  }

  private async hasLiveRender(
    generation: Pick<VideoGenerationEntity, 'id' | 'attempt' | 'status'>,
    workspaceId: string,
  ): Promise<boolean> {
    if (generation.status !== VideoGenerationStatus.RENDERING) return false
    const job = await this.queue.getJob(
      studioJobId(generation.id, STUDIO_STEP.RENDER, generation.attempt),
    )
    return (
      !!job && job.data.workspaceId === workspaceId && LIVE_JOB_STATES.has(await job.getState())
    )
  }
}
