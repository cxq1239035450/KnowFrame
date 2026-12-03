/**
 * @file 任务枚举
 * @description 定义任务状态与计划步骤类型，驱动编排流程与前端展示。
 */

/** 任务状态 */
export const TaskStatus = {
  /** 已创建，等待调度 */
  PENDING: 'pending',
  /** 情报采集中 */
  COLLECTING: 'collecting',
  /** 视频制作中（含返工） */
  PRODUCING: 'producing',
  /** 等待审核 */
  REVIEWING: 'reviewing',
  /** 审核通过并已归档 */
  COMPLETED: 'completed',
  /** 返工次数超过上限，转人工处理 */
  NEEDS_MANUAL: 'needs_manual',
  /** 执行失败 */
  FAILED: 'failed',
} as const
export type TaskStatus = (typeof TaskStatus)[keyof typeof TaskStatus]

/** 任务计划步骤类型 */
export const TaskStepType = {
  COLLECT: 'collect',
  RETRIEVE: 'retrieve',
  PRODUCE: 'produce',
  REVIEW: 'review',
} as const
export type TaskStepType = (typeof TaskStepType)[keyof typeof TaskStepType]
