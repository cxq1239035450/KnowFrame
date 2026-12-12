/**
 * @file 后台任务通知铃铛
 * @description 顶部导航栏右侧：有任务运行时铃铛左边显示“N 个任务运行中”；铃铛角标是未读的已结束任务数。点开后分“通知”（最近结束的任务，未读带红点，可全部已读）与“运行中”两个列表，点击任务打开对应详情页并标记已读。处理加载、空数据与请求失败。
 */
import { BellOutlined } from '@ant-design/icons'
import { Badge, Button, Empty, Flex, Popover, Spin, Tabs, Typography } from 'antd'
import { useState } from 'react'
import type { TaskActivity } from '@knowframe/shared'
import { useTaskNotifications } from '../hooks/useTaskNotifications'
import { TaskActivityItem } from './TaskActivityItem'

type PanelTab = 'notices' | 'running'

interface TaskListProps {
  items: readonly TaskActivity[]
  empty: string
  now: number
  isUnread: (activity: TaskActivity) => boolean
  onOpen: (activity: TaskActivity) => void
}

function TaskList({ items, empty, now, isUnread, onOpen }: TaskListProps): React.JSX.Element {
  if (items.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={empty} />
  }
  return (
    <div className="task-center-list">
      {items.map(item => (
        <TaskActivityItem
          key={item.key}
          activity={item}
          unread={isUnread(item)}
          now={now}
          onOpen={onOpen}
        />
      ))}
    </div>
  )
}

export function TaskNotificationBell(): React.JSX.Element {
  const center = useTaskNotifications()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<PanelTab>('notices')

  const openTask = (activity: TaskActivity): void => {
    setOpen(false)
    center.open(activity)
  }

  const showPanel = (next: PanelTab): void => {
    setTab(next)
    setOpen(true)
  }

  const body = center.isPending ? (
    <Flex justify="center" style={{ padding: 24 }}>
      <Spin />
    </Flex>
  ) : center.isError ? (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="任务动态加载失败，稍后自动重试" />
  ) : null

  const content = (
    <div className="task-center">
      {body ?? (
        <Tabs
          size="small"
          activeKey={tab}
          onChange={key => setTab(key === 'running' ? 'running' : 'notices')}
          tabBarExtraContent={
            tab === 'notices' ? (
              <Button
                type="link"
                size="small"
                disabled={center.unreadCount === 0}
                onClick={center.markAllRead}
              >
                全部已读
              </Button>
            ) : null
          }
          items={[
            {
              key: 'notices',
              label: `通知${center.unreadCount > 0 ? `（${center.unreadCount}）` : ''}`,
              children: (
                <TaskList
                  items={center.finished}
                  empty="最近 72 小时没有结束的任务"
                  now={center.now}
                  isUnread={center.isUnread}
                  onOpen={openTask}
                />
              ),
            },
            {
              key: 'running',
              label: `运行中（${center.running.length}）`,
              children: (
                <TaskList
                  items={center.running}
                  empty="没有运行中的任务"
                  now={center.now}
                  isUnread={() => false}
                  onOpen={openTask}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  )

  return (
    <Flex align="center" gap={12}>
      {center.running.length > 0 && (
        <Button
          className="running-task-count"
          type="text"
          size="small"
          onClick={() => showPanel('running')}
        >
          <Badge status="processing" />
          <Typography.Text type="secondary">{center.running.length} 个任务运行中</Typography.Text>
        </Button>
      )}
      <Popover
        trigger="click"
        placement="bottomRight"
        arrow={false}
        open={open}
        onOpenChange={setOpen}
        content={content}
      >
        <Badge count={center.unreadCount} size="small" overflowCount={99} offset={[-6, 6]}>
          <Button
            type="text"
            shape="circle"
            icon={<BellOutlined style={{ fontSize: 18 }} />}
            aria-label={`后台任务通知${center.unreadCount > 0 ? `，${center.unreadCount} 条未读` : ''}`}
          />
        </Badge>
      </Popover>
    </Flex>
  )
}
