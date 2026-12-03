/**
 * @file 任务状态展示配置
 * @description 定义各任务状态的中文名、标签颜色与流程步骤位置，并判断任务是否仍在推进中（需要轮询）。
 */
import { type Task, TaskStatus } from '@knowframe/shared'

interface StatusMeta {
  label: string
  color: string
}

export const TASK_STATUS_META: Record<TaskStatus, StatusMeta> = {
  [TaskStatus.PENDING]: { label: '待调度', color: 'default' },
  [TaskStatus.COLLECTING]: { label: '采集中', color: 'processing' },
  [TaskStatus.PRODUCING]: { label: '制作中', color: 'processing' },
  [TaskStatus.REVIEWING]: { label: '待审核', color: 'warning' },
  [TaskStatus.COMPLETED]: { label: '已归档', color: 'success' },
  [TaskStatus.NEEDS_MANUAL]: { label: '转人工', color: 'magenta' },
  [TaskStatus.FAILED]: { label: '失败', color: 'error' },
}

export const TASK_STATUS_OPTIONS = Object.values(TaskStatus).map(value => ({
  value,
  label: TASK_STATUS_META[value].label,
}))

const ACTIVE_STATUSES: ReadonlySet<TaskStatus> = new Set([
  TaskStatus.PENDING,
  TaskStatus.COLLECTING,
  TaskStatus.PRODUCING,
])

export const isTaskActive = (task: Pick<Task, 'status'>): boolean => ACTIVE_STATUSES.has(task.status)

export const FLOW_STEPS = ['采集情报', '制作视频', '审核', '归档'] as const

/** 当前状态在流程步骤条中的位置与状态 */
export function getFlowProgress(status: TaskStatus): { current: number; status: 'wait' | 'process' | 'finish' | 'error' } {
  switch (status) {
    case TaskStatus.PENDING:
      return { current: 0, status: 'wait' }
    case TaskStatus.COLLECTING:
      return { current: 0, status: 'process' }
    case TaskStatus.PRODUCING:
      return { current: 1, status: 'process' }
    case TaskStatus.REVIEWING:
      return { current: 2, status: 'process' }
    case TaskStatus.COMPLETED:
      return { current: 3, status: 'finish' }
    case TaskStatus.NEEDS_MANUAL:
      return { current: 2, status: 'error' }
    case TaskStatus.FAILED:
      return { current: 1, status: 'error' }
  }
}
