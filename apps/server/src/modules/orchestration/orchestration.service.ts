/**
 * @file 编排服务
 * @description 任务的创建、查询与审核入口：创建时拆解需求并启动采集，查询时返回任务视图与审核记录。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  type CreateReviewInput,
  type CreateTaskInput,
  type PageResult,
  type Review,
  type Task,
  type TaskListQuery,
  TaskStatus,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { TaskEntity } from './entities/task.entity'
import { IntakeService } from './intake/intake.service'
import { toTaskView } from './orchestration.mapper'
import { ReviewService } from './review/review.service'
import { TaskSchedulerService } from './scheduler/task-scheduler.service'

@Injectable()
export class OrchestrationService {
  constructor(
    @InjectRepository(TaskEntity)
    private readonly taskRepository: Repository<TaskEntity>,
    private readonly intake: IntakeService,
    private readonly scheduler: TaskSchedulerService,
    private readonly reviewService: ReviewService,
  ) {}

  async create(input: CreateTaskInput): Promise<Task> {
    const plan = await this.intake.plan(input)
    const task = await this.taskRepository.save(
      this.taskRepository.create({
        title: input.title,
        requirement: input.requirement,
        keywords: input.keywords,
        status: TaskStatus.PENDING,
        plan,
        deliverable: null,
        reworkRound: 0,
        failureReason: null,
      }),
    )
    await this.scheduler.startCollect(task)
    return this.get(task.id)
  }

  async list(query: TaskListQuery): Promise<PageResult<Task>> {
    const [tasks, total] = await this.taskRepository.findAndCount({
      where: query.status ? { status: query.status } : {},
      order: { createdAt: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(tasks.map(toTaskView), total, query)
  }

  async get(id: string): Promise<Task> {
    const task = await this.taskRepository.findOne({ where: { id } })
    if (!task) throw BusinessException.notFound('任务', id)
    return toTaskView(task)
  }

  async listReviews(taskId: string): Promise<Review[]> {
    await this.get(taskId)
    return this.reviewService.listByTask(taskId)
  }

  submitReview(taskId: string, input: CreateReviewInput): Promise<Review> {
    return this.reviewService.submit(taskId, input)
  }
}
