/**
 * @file 行业采集配置标签页
 * @description 顶部展示每日定时采集状态，下方为行业采集配置列表，可新增、编辑、启停与“立即采集”。还没有配置时主按钮为“新增配置”，已有配置时主按钮为“新建采集”；保存配置后提示可立即按这份配置采集。采集抽屉由上层页面打开。
 */
import { PlusOutlined, ThunderboltOutlined } from '@ant-design/icons'
import type { IntelTopic } from '@knowframe/shared'
import { Alert, Button, Card, Flex } from 'antd'
import { useState } from 'react'
import { useIntelTopicCatalog } from '../api/intel-social.api'
import { IntelTopicModal } from './IntelTopicModal'
import { IntelTopicTable } from './IntelTopicTable'
import { ScheduleCard } from './ScheduleCard'

/** 弹窗状态：null 为关闭；topic 为空表示新增 */
type EditingState = { topic?: IntelTopic } | null

interface TopicsTabProps {
  /** 打开新建采集；传入配置时按该配置预填 */
  onCollect: (topic?: IntelTopic) => void
}

export function TopicsTab({ onCollect }: TopicsTabProps): React.JSX.Element {
  const [editing, setEditing] = useState<EditingState>(null)
  const [saved, setSaved] = useState<IntelTopic>()
  const { data } = useIntelTopicCatalog()
  const empty = data?.total === 0
  const create = (): void => setEditing({})

  return (
    <Flex vertical gap={16}>
      <ScheduleCard />
      <Card
        size="small"
        title="行业采集配置"
        extra={
          <Flex gap={8}>
            <Button
              type={empty ? 'primary' : 'default'}
              size="small"
              icon={<PlusOutlined />}
              onClick={create}
            >
              新增配置
            </Button>
            {!empty && (
              <Button
                type="primary"
                size="small"
                icon={<ThunderboltOutlined />}
                onClick={() => onCollect()}
              >
                新建采集
              </Button>
            )}
          </Flex>
        }
      >
        <Flex vertical gap={12}>
          {saved && (
            <Alert
              type="success"
              showIcon
              closable={{ onClose: () => setSaved(undefined) }}
              title={`已保存「${saved.name}」，可以按这份配置立即采集。`}
              action={
                <Button size="small" type="primary" onClick={() => onCollect(saved)}>
                  立即采集
                </Button>
              }
            />
          )}
          <IntelTopicTable
            onEdit={topic => setEditing({ topic })}
            onCollect={onCollect}
            onCreate={create}
          />
        </Flex>
      </Card>
      {editing && (
        <IntelTopicModal
          key={editing.topic?.id ?? 'new'}
          topic={editing.topic}
          onSaved={setSaved}
          onClose={() => setEditing(null)}
        />
      )}
    </Flex>
  )
}
