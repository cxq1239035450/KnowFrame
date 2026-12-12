/**
 * @file 后台任务动态 schema
 * @description 定义顶部通知铃铛的数据：一条后台任务（类型、状态、所属功能页、对应记录 id、标题与说明、开始与最后更新时间）以及“运行中 + 最近结束”的任务列表；各业务模块返回相同结构，由首页模块合并。
 */
import { z } from 'zod'
import { AppSection } from '../enums/dashboard.enum'
import { TaskActivityKind, TaskActivityState } from '../enums/task-activity.enum'

export const TaskActivitySchema = z.object({
  /**
   * 稳定标识 <类型>-<记录 id>[-<执行次数>]：同一次执行从运行中到结束保持不变，
   * 重新执行时变化，前端据此判断已读与“刚刚完成”
   */
  key: z.string().min(1),
  kind: z.enum(TaskActivityKind),
  state: z.enum(TaskActivityState),
  section: z.enum(AppSection),
  /** 详情链接用到的记录 id（发布任务为成片 id） */
  targetId: z.string().min(1),
  title: z.string(),
  description: z.string().nullable(),
  startedAt: z.iso.datetime(),
  /** 运行中为最后更新时间，已结束为结束时间 */
  updatedAt: z.iso.datetime(),
})
export type TaskActivity = z.infer<typeof TaskActivitySchema>

/** 一个业务模块的任务动态：运行中按开始时间倒序，已结束按结束时间倒序 */
export const TaskActivityGroupSchema = z.object({
  running: z.array(TaskActivitySchema),
  finished: z.array(TaskActivitySchema),
})
export type TaskActivityGroup = z.infer<typeof TaskActivityGroupSchema>

export const TaskActivityFeedSchema = TaskActivityGroupSchema.extend({
  generatedAt: z.iso.datetime(),
})
export type TaskActivityFeed = z.infer<typeof TaskActivityFeedSchema>
