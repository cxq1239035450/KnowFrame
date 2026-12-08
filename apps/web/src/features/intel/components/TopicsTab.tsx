/**
 * @file 行业采集配置标签页
 * @description 顶部展示每日定时采集状态，下方为行业采集配置列表（关键词、Hashtag、版位、市场与语言），可新增、编辑与启停；定时采集按启用中的配置执行。
 */
import { PlusOutlined } from '@ant-design/icons'
import type { IntelTopic } from '@knowframe/shared'
import { Button, Card, Flex } from 'antd'
import { useState } from 'react'
import { IntelTopicModal } from './IntelTopicModal'
import { IntelTopicTable } from './IntelTopicTable'
import { ScheduleCard } from './ScheduleCard'

/** 弹窗状态：null 为关闭；topic 为空表示新增 */
type EditingState = { topic?: IntelTopic } | null

export function TopicsTab(): React.JSX.Element {
  const [editing, setEditing] = useState<EditingState>(null)

  return (
    <Flex vertical gap={16}>
      <ScheduleCard />
      <Card
        size="small"
        title="行业采集配置"
        extra={
          <Button
            type="primary"
            size="small"
            icon={<PlusOutlined />}
            onClick={() => setEditing({})}
          >
            新增配置
          </Button>
        }
      >
        <IntelTopicTable onEdit={topic => setEditing({ topic })} />
      </Card>
      {editing && (
        <IntelTopicModal
          key={editing.topic?.id ?? 'new'}
          topic={editing.topic}
          onClose={() => setEditing(null)}
        />
      )}
    </Flex>
  )
}
