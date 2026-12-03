/**
 * @file 编排映射
 * @description 把任务与审核实体显式映射为共享包中的对外结构。
 */
import type { Review, Task } from '@knowframe/shared'
import type { TaskReviewEntity } from './entities/task-review.entity'
import type { TaskEntity } from './entities/task.entity'

export function toTaskView(entity: TaskEntity): Task {
  return {
    id: entity.id,
    title: entity.title,
    requirement: entity.requirement,
    keywords: entity.keywords,
    status: entity.status,
    plan: entity.plan,
    deliverable: entity.deliverable,
    reworkRound: entity.reworkRound,
    failureReason: entity.failureReason,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

export function toReviewView(entity: TaskReviewEntity): Review {
  return {
    id: entity.id,
    taskId: entity.taskId,
    round: entity.round,
    decision: entity.decision,
    comments: entity.comments,
    issues: entity.issues,
    createdAt: entity.createdAt.toISOString(),
  }
}
