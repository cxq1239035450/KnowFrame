/**
 * @file 审核服务
 * @description 处理审核结论：通过则归档到知识库并完成任务；打回则带着问题发起下一轮制作，超过返工上限转人工。使用行锁防止同一任务被并发重复审核。
 */
import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { DataSource, type EntityManager, Repository } from 'typeorm'
import { type CreateReviewInput, type Review, ReviewDecision, TaskStatus } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { BusinessException } from '@exceptions/business.exception'
import { KnowledgeIngestService } from '@modules/knowledge/ingest/knowledge-ingest.service'
import { TaskReviewEntity } from '../entities/task-review.entity'
import { TaskEntity } from '../entities/task.entity'
import { toReviewView } from '../orchestration.mapper'
import { TaskSchedulerService } from '../scheduler/task-scheduler.service'

interface ReworkPlan {
  task: TaskEntity
  round: number
  issues: string[]
}

@Injectable()
export class ReviewService {
  private readonly maxReworkRounds: number

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(TaskReviewEntity)
    private readonly reviewRepository: Repository<TaskReviewEntity>,
    private readonly scheduler: TaskSchedulerService,
    private readonly knowledgeIngest: KnowledgeIngestService,
    config: ConfigService<Env, true>,
  ) {
    this.maxReworkRounds = config.get('MAX_REWORK_ROUNDS', { infer: true })
  }

  async listByTask(taskId: string): Promise<Review[]> {
    const reviews = await this.reviewRepository.find({ where: { taskId }, order: { createdAt: 'ASC' } })
    return reviews.map(toReviewView)
  }

  async submit(taskId: string, input: CreateReviewInput): Promise<Review> {
    const { review, rework } = await this.dataSource.transaction(async manager => {
      const task = await manager.findOne(TaskEntity, {
        where: { id: taskId },
        lock: { mode: 'pessimistic_write' },
      })
      if (!task) throw BusinessException.notFound('任务', taskId)
      if (task.status !== TaskStatus.REVIEWING || !task.deliverable) {
        throw BusinessException.invalidState(`任务当前状态为 ${task.status}，只有待审核的任务可以提交审核`)
      }

      const review = await manager.save(
        manager.create(TaskReviewEntity, {
          taskId,
          round: task.reworkRound,
          decision: input.decision,
          comments: input.comments,
          issues: input.issues,
        }),
      )
      const rework = await this.applyDecision(manager, task, input)
      return { review: toReviewView(review), rework }
    })
    // 必须在事务提交后下发：worker 的回报是带前置状态的条件更新，提交前它看不到 producing 状态
    if (rework) await this.scheduler.dispatchRework(rework.task, rework.round, rework.issues)
    return review
  }

  /** 返回需要在提交后下发的返工计划 */
  private async applyDecision(
    manager: EntityManager,
    task: TaskEntity,
    input: CreateReviewInput,
  ): Promise<ReworkPlan | null> {
    if (input.decision === ReviewDecision.APPROVED) {
      await this.knowledgeIngest.archiveWork({
        taskId: task.id,
        title: task.title,
        requirement: task.requirement,
        deliverable: task.deliverable!,
        round: task.reworkRound,
        reviewComments: input.comments,
      })
      await manager.update(TaskEntity, { id: task.id }, { status: TaskStatus.COMPLETED, failureReason: null })
      return null
    }

    const nextRound = task.reworkRound + 1
    if (nextRound > this.maxReworkRounds) {
      await manager.update(
        TaskEntity,
        { id: task.id },
        {
          status: TaskStatus.NEEDS_MANUAL,
          failureReason: `已返工 ${task.reworkRound} 轮仍未通过审核，转人工处理`,
        },
      )
      return null
    }
    await manager.update(TaskEntity, { id: task.id }, { status: TaskStatus.PRODUCING, reworkRound: nextRound })
    return { task, round: nextRound, issues: input.issues }
  }
}
