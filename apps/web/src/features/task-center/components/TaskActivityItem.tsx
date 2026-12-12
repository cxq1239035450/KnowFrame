/**
 * @file 后台任务条目
 * @description 通知铃铛列表中的一条任务：状态图标、标题与说明、任务类型与相对时间（运行中显示开始时间，已结束显示结束时间），未读时右侧带红点；点击或回车打开详情页。
 */
import { CheckCircleFilled, CloseCircleFilled, LoadingOutlined } from '@ant-design/icons'
import { TASK_ACTIVITY_KIND_LABELS, type TaskActivity, TaskActivityState } from '@knowframe/shared'
import { Badge, Flex, theme, Typography } from 'antd'
import { formatRelativeTime } from '@/lib/format'

interface TaskActivityItemProps {
  activity: TaskActivity
  unread: boolean
  now: number
  onOpen: (activity: TaskActivity) => void
}

export function TaskActivityItem({
  activity,
  unread,
  now,
  onOpen,
}: TaskActivityItemProps): React.JSX.Element {
  const { token } = theme.useToken()
  const running = activity.state === TaskActivityState.RUNNING
  const icon = running ? (
    <LoadingOutlined style={{ color: token.colorPrimary }} />
  ) : activity.state === TaskActivityState.SUCCEEDED ? (
    <CheckCircleFilled style={{ color: token.colorSuccess }} />
  ) : (
    <CloseCircleFilled style={{ color: token.colorError }} />
  )
  const time = formatRelativeTime(running ? activity.startedAt : activity.updatedAt, now)

  return (
    <div
      className="task-center-item"
      role="button"
      tabIndex={0}
      onClick={() => onOpen(activity)}
      onKeyDown={event => {
        if (event.key === 'Enter') onOpen(activity)
      }}
    >
      <Flex gap={10} align="start">
        <span style={{ fontSize: 16, lineHeight: '22px' }}>{icon}</span>
        <Flex vertical style={{ flex: 1, minWidth: 0 }}>
          <Flex justify="space-between" align="center" gap={8}>
            <Typography.Text strong ellipsis>
              {activity.title}
            </Typography.Text>
            {unread && <Badge status="error" />}
          </Flex>
          {activity.description && (
            <Typography.Text type="secondary" ellipsis={{ tooltip: activity.description }}>
              {activity.description}
            </Typography.Text>
          )}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {TASK_ACTIVITY_KIND_LABELS[activity.kind]} · {running ? '开始于' : ''}
            {time}
          </Typography.Text>
        </Flex>
      </Flex>
    </div>
  )
}
