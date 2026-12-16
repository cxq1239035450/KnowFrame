/**
 * @file 行业采集配置列表
 * @description 分页展示行业采集配置：名称、关键词、Hashtag、版位、目标市场、内容语言（未限定显示“不限”）、定时规则与采集内容（下方显示下次执行时间，停用、仅手动或总开关未开启时说明原因）、启用开关（直接修改，停用后不参与定时采集）、立即采集（按该配置打开新建采集）、编辑与删除入口（删除的确认由上层处理）。空列表时提供“新增配置”按钮。
 */
import { DeleteOutlined, EditOutlined, PlusOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { IntelScheduleFrequency, type IntelTopic } from '@knowframe/shared'
import { Alert, App, Button, Empty, Flex, Switch, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { formatDateTime } from '@/lib/format'
import { useIntelTopics, useUpdateIntelTopic } from '../api/intel-social.api'
import { describeCollectContent, describeTopicSchedule } from '../intel-schedule'
import { formatLanguage, formatMarket } from '../social-labels'
import { PlacementTags, ValueTags } from './SocialTags'

const PAGE_SIZE = 20

function scheduleNote(topic: IntelTopic): string | null {
  if (topic.scheduleFrequency === IntelScheduleFrequency.MANUAL) return null
  if (!topic.enabled) return '已停用，暂不执行'
  return topic.nextScheduledAt ? `下次 ${formatDateTime(topic.nextScheduledAt)}` : '定时采集未开启'
}

function ScheduleCell({ topic }: { topic: IntelTopic }): React.JSX.Element {
  const manual = topic.scheduleFrequency === IntelScheduleFrequency.MANUAL
  const note = scheduleNote(topic)
  return (
    <Flex vertical gap={2}>
      <Typography.Text type={manual ? 'secondary' : undefined}>
        {describeTopicSchedule(topic)}
      </Typography.Text>
      {!manual && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {describeCollectContent(topic)}
          {note && ` · ${note}`}
        </Typography.Text>
      )}
    </Flex>
  )
}

interface IntelTopicTableProps {
  onEdit: (topic: IntelTopic) => void
  onCollect: (topic: IntelTopic) => void
  onDelete: (topic: IntelTopic) => void
  onCreate: () => void
}

export function IntelTopicTable({
  onEdit,
  onCollect,
  onDelete,
  onCreate,
}: IntelTopicTableProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const { message } = App.useApp()
  const { data, isFetching, error } = useIntelTopics({ page, pageSize: PAGE_SIZE })
  const update = useUpdateIntelTopic()

  const toggle = async (topic: IntelTopic, enabled: boolean): Promise<void> => {
    try {
      await update.mutateAsync({ id: topic.id, body: { enabled } })
      message.success(enabled ? `已启用 ${topic.name}` : `已停用 ${topic.name}`)
    } catch (err) {
      message.error(`修改失败：${getErrorMessage(err)}`)
    }
  }

  const columns: ColumnsType<IntelTopic> = [
    {
      title: '名称',
      dataIndex: 'name',
      width: 160,
      render: (name: string) => <Typography.Text strong>{name}</Typography.Text>,
    },
    {
      title: '关键词',
      dataIndex: 'keywords',
      render: (keywords: string[]) => <ValueTags values={keywords} />,
    },
    {
      title: 'Hashtag',
      dataIndex: 'hashtags',
      render: (hashtags: string[]) => <ValueTags values={hashtags} color="blue" />,
    },
    {
      title: '版位',
      dataIndex: 'placements',
      width: 260,
      render: (placements: IntelTopic['placements']) => <PlacementTags placements={placements} />,
    },
    {
      title: '市场',
      dataIndex: 'market',
      width: 100,
      render: (market: IntelTopic['market']) => formatMarket(market),
    },
    {
      title: '语言',
      dataIndex: 'language',
      width: 110,
      render: (language: IntelTopic['language']) => formatLanguage(language),
    },
    {
      title: '定时',
      key: 'schedule',
      width: 220,
      render: (_, topic) => <ScheduleCell topic={topic} />,
    },
    {
      title: '启用',
      key: 'enabled',
      width: 80,
      render: (_, topic) => (
        <Switch
          size="small"
          checked={topic.enabled}
          loading={update.isPending && update.variables?.id === topic.id}
          onChange={checked => void toggle(topic, checked)}
        />
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 230,
      render: (_, topic) => (
        <Flex gap={0}>
          <Button
            type="link"
            size="small"
            icon={<ThunderboltOutlined />}
            onClick={() => onCollect(topic)}
          >
            立即采集
          </Button>
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => onEdit(topic)}>
            编辑
          </Button>
          <Button
            type="link"
            size="small"
            danger
            icon={<DeleteOutlined />}
            onClick={() => onDelete(topic)}
          >
            删除
          </Button>
        </Flex>
      ),
    },
  ]

  return (
    <Flex vertical gap={12}>
      {error && (
        <Alert type="error" showIcon title={`读取行业采集配置失败：${getErrorMessage(error)}`} />
      )}
      <Table
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={data?.items}
        loading={isFetching && !data}
        scroll={{ x: 1380 }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
        locale={{
          emptyText: (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有行业采集配置">
              <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
                新增配置
              </Button>
            </Empty>
          ),
        }}
      />
    </Flex>
  )
}
