/**
 * @file 任务状态标签
 * @description 以带颜色的标签展示任务状态。
 */
import type { TaskStatus } from '@knowframe/shared'
import { Tag } from 'antd'
import { TASK_STATUS_META } from '../task-status'

export function TaskStatusTag({ status }: { status: TaskStatus }): React.JSX.Element {
  const meta = TASK_STATUS_META[status]
  return <Tag color={meta.color}>{meta.label}</Tag>
}
