/**
 * @file 任务 schema
 * @description 定义任务的创建请求、计划步骤、列表查询与返回结构。
 */
import { z } from 'zod'
import { TaskStatus, TaskStepType } from '../enums/task.enum'
import { PaginationQuerySchema } from './common.schema'
import { VideoDeliverableSchema } from './video.schema'

/** 创建任务请求 */
export const CreateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  requirement: z.string().trim().min(1).max(5000),
  /** 采集关键词 */
  keywords: z.array(z.string().trim().min(1).max(50)).min(1).max(10),
})
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>

/** 任务计划中的单个步骤 */
export const TaskPlanStepSchema = z.object({
  type: z.enum(TaskStepType),
  description: z.string(),
})
export type TaskPlanStep = z.infer<typeof TaskPlanStepSchema>

/** 任务 */
export const TaskSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  requirement: z.string(),
  keywords: z.array(z.string()),
  status: z.enum(TaskStatus),
  plan: z.array(TaskPlanStepSchema),
  deliverable: VideoDeliverableSchema.nullable(),
  /** 已返工轮数 */
  reworkRound: z.number().int().min(0),
  /** 最近一次失败原因 */
  failureReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Task = z.infer<typeof TaskSchema>

/** 任务列表查询 */
export const TaskListQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(TaskStatus).optional(),
})
export type TaskListQuery = z.infer<typeof TaskListQuerySchema>
