/**
 * @file 最近动态卡片
 * @description 按时间倒序列出各模块的最近动态（采集批次、审批结论、视频生成、分析与发布），使用原生 button 元素承接点击与键盘导航进入对应功能页。
 */
import type { DashboardActivity } from '@knowframe/shared'
import { Card, Empty, Flex, Typography, theme } from 'antd'
import { useNavigate } from 'react-router'
import { formatDateTime } from '@/lib/format'
import { sectionPath } from '../home'
import { SectionTag } from './SectionTag'

export function ActivityCard({
  activities,
}: {
  activities: readonly DashboardActivity[]
}): React.JSX.Element {
  const navigate = useNavigate()
  const { token } = theme.useToken()
  return (
    <Card size="small" title="最近动态">
      {activities.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有动态" />
      ) : (
        <Flex vertical>
          {activities.map((activity, index) => (
            <button
              key={activity.id}
              type="button"
              onClick={() => navigate(sectionPath(activity.section))}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'start',
                background: 'transparent',
                border: 'none',
                borderTop: index === 0 ? undefined : `1px solid ${token.colorBorderSecondary}`,
                padding: '8px 0',
                cursor: 'pointer',
                font: 'inherit',
                color: 'inherit',
              }}
            >
              <Flex vertical gap={2}>
                <Flex justify="space-between" align="center" gap={8}>
                  <Flex align="center" gap={8} style={{ minWidth: 0 }}>
                    <SectionTag section={activity.section} />
                    <Typography.Text strong ellipsis>
                      {activity.title}
                    </Typography.Text>
                  </Flex>
                  <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                    {formatDateTime(activity.occurredAt)}
                  </Typography.Text>
                </Flex>
                <Typography.Text type="secondary" ellipsis={{ tooltip: activity.description }}>
                  {activity.description}
                </Typography.Text>
              </Flex>
            </button>
          ))}
        </Flex>
      )}
    </Card>
  )
}
