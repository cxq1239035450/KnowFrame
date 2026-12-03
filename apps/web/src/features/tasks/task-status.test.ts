/**
 * @file 任务状态展示配置测试
 * @description 覆盖轮询判断与流程步骤映射。
 */
import { TaskStatus } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { getFlowProgress, isTaskActive, TASK_STATUS_META } from './task-status'

describe('task-status', () => {
  it('每个状态都有展示配置', () => {
    Object.values(TaskStatus).forEach(status => expect(TASK_STATUS_META[status].label).toBeTruthy())
  })

  it('只有推进中的任务需要轮询', () => {
    expect(isTaskActive({ status: TaskStatus.COLLECTING })).toBe(true)
    expect(isTaskActive({ status: TaskStatus.REVIEWING })).toBe(false)
    expect(isTaskActive({ status: TaskStatus.COMPLETED })).toBe(false)
  })

  it('转人工停在审核步骤并标记异常', () => {
    expect(getFlowProgress(TaskStatus.NEEDS_MANUAL)).toEqual({ current: 2, status: 'error' })
  })
})
