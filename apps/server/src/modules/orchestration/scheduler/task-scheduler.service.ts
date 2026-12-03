/**
 * @file 任务调度服务
 * @description 推进任务状态机：下发采集、采集完成后检索资料并下发制作、制作完成后进入审核。状态变更都是带前置状态的条件更新，重复或过期的事件不会重复推进流程；且总是先改状态再下发队列任务，避免 worker 回报早于状态变更而被丢弃。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity'
import { TaskStatus } from '@knowframe/shared'
import type { IntelCollectCompletedEvent, IntelCollectFailedEvent } from '@modules/intel/intel.events'
import { IntelService } from '@modules/intel/intel.service'
import { KnowledgeSearchService } from '@modules/knowledge/search/knowledge-search.service'
import type { VideoProduceCompletedEvent, VideoProduceFailedEvent } from '@modules/video/video.events'
import { VideoService } from '@modules/video/video.service'
import { TaskEntity } from '../entities/task.entity'

/** 每次制作检索的资料条数 */
export const MATERIAL_TOP_K = 5

type ProductionTarget = Pick<TaskEntity, 'id' | 'title' | 'requirement' | 'keywords'>

@Injectable()
export class TaskSchedulerService {
  constructor(
    @InjectRepository(TaskEntity)
    private readonly taskRepository: Repository<TaskEntity>,
    private readonly intelService: IntelService,
    private readonly knowledgeSearch: KnowledgeSearchService,
    private readonly videoService: VideoService,
  ) {}

  async startCollect(task: Pick<TaskEntity, 'id' | 'keywords'>): Promise<void> {
    if (!(await this.transition(task.id, TaskStatus.PENDING, { status: TaskStatus.COLLECTING }))) return
    try {
      await this.intelService.dispatchCollect({ taskId: task.id, keywords: task.keywords })
    } catch (error) {
      await this.transition(task.id, TaskStatus.COLLECTING, {
        status: TaskStatus.FAILED,
        failureReason: `下发采集失败：${error instanceof Error ? error.message : String(error)}`,
      })
      throw error
    }
  }

  async handleCollectCompleted(event: IntelCollectCompletedEvent): Promise<void> {
    const task = await this.taskRepository.findOne({ where: { id: event.taskId } })
    if (!task) return
    if (task.status === TaskStatus.COLLECTING) {
      if (!(await this.transition(task.id, TaskStatus.COLLECTING, { status: TaskStatus.PRODUCING }))) return
    } else if (task.status !== TaskStatus.PRODUCING || task.reworkRound !== 0 || task.deliverable) {
      return
    }
    // 处于首轮制作但上次下发失败时，采集任务重试会走到这里重新下发；已下发过的会按 jobId 去重
    await this.dispatchProduction(task, 0, [])
  }

  async handleCollectFailed(event: IntelCollectFailedEvent): Promise<void> {
    await this.transition(event.taskId, TaskStatus.COLLECTING, {
      status: TaskStatus.FAILED,
      failureReason: `采集失败：${event.reason}`,
    })
  }

  async handleProduceCompleted(event: VideoProduceCompletedEvent): Promise<void> {
    await this.transition(
      event.taskId,
      TaskStatus.PRODUCING,
      { status: TaskStatus.REVIEWING, deliverable: event.deliverable as QueryDeepPartialEntity<TaskEntity['deliverable']> },
      event.round,
    )
  }

  async handleProduceFailed(event: VideoProduceFailedEvent): Promise<void> {
    await this.transition(
      event.taskId,
      TaskStatus.PRODUCING,
      { status: TaskStatus.FAILED, failureReason: `第 ${event.round} 轮制作失败：${event.reason}` },
      event.round,
    )
  }

  /** 下发返工轮次；任务此时已处于 producing，下发失败则标记 failed，避免任务停在没有队列任务的制作中 */
  async dispatchRework(task: ProductionTarget, round: number, issues: string[]): Promise<void> {
    try {
      await this.dispatchProduction(task, round, issues)
    } catch (error) {
      await this.transition(
        task.id,
        TaskStatus.PRODUCING,
        {
          status: TaskStatus.FAILED,
          failureReason: `第 ${round} 轮返工下发失败：${error instanceof Error ? error.message : String(error)}`,
        },
        round,
      )
      throw error
    }
  }

  /** 检索资料并下发一轮制作；同一轮重复下发会被队列去重 */
  async dispatchProduction(task: ProductionTarget, round: number, issues: string[]): Promise<void> {
    const materials = await this.knowledgeSearch.search({
      query: [task.title, task.requirement, ...task.keywords].join(' '),
      topK: MATERIAL_TOP_K,
    })
    await this.videoService.dispatchProduce({
      taskId: task.id,
      round,
      requirement: task.requirement,
      materials,
      issues,
    })
  }

  /** 仅当任务处于 from 状态（且轮次匹配）时更新，返回是否更新成功 */
  private async transition(
    taskId: string,
    from: TaskStatus,
    changes: QueryDeepPartialEntity<TaskEntity>,
    round?: number,
  ): Promise<boolean> {
    const result = await this.taskRepository.update(
      { id: taskId, status: from, ...(round !== undefined && { reworkRound: round }) },
      changes,
    )
    return (result.affected ?? 0) > 0
  }
}
