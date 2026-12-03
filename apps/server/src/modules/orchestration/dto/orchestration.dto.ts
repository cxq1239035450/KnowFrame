/**
 * @file 编排 DTO
 * @description 基于共享 schema 生成任务与审核接口的请求与响应 DTO。
 */
import { createZodDto } from 'nestjs-zod'
import {
  CreateReviewSchema,
  CreateTaskSchema,
  ReviewSchema,
  TaskListQuerySchema,
  TaskSchema,
  pageResultSchema,
} from '@knowframe/shared'

export class CreateTaskDto extends createZodDto(CreateTaskSchema) {}

export class TaskListQueryDto extends createZodDto(TaskListQuerySchema) {}

export class CreateReviewDto extends createZodDto(CreateReviewSchema) {}

export class TaskDto extends createZodDto(TaskSchema) {}

export class TaskPageDto extends createZodDto(pageResultSchema(TaskSchema)) {}

export class ReviewDto extends createZodDto(ReviewSchema) {}
