/**
 * @file 生成记录
 * @description 分页展示生成任务（最新在前），可打开到脚本面板或对已出片的任务打分；有执行中的任务时自动刷新。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Card, Flex, Image, Space, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useVideoGenerations } from '../api/video-studio.api'
import { formatPublishLabel } from '../publish-options'
import { GenerationStatusTag } from './GenerationStatusTag'

const PAGE_SIZE = 10

interface GenerationHistoryProps {
  selectedId: string | undefined
  onOpen: (id: string) => void
  onRate: (renderId: string) => void
}

export function GenerationHistory({
  selectedId,
  onOpen,
  onRate,
}: GenerationHistoryProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const { data, isFetching, error, refetch } = useVideoGenerations({ page, pageSize: PAGE_SIZE })

  const columns: ColumnsType<VideoGeneration> = [
    { title: '创建时间', dataIndex: 'createdAt', width: 170, render: formatDateTime },
    {
      title: '素材',
      key: 'source',
      render: (_, item) => (
        <Flex gap={8} align="center">
          {item.imageUrl && (
            <Image
              src={item.imageUrl}
              alt=""
              width={40}
              height={40}
              style={{ objectFit: 'cover' }}
            />
          )}
          <Typography.Paragraph
            type="secondary"
            ellipsis={{ rows: 2 }}
            style={{ margin: 0, maxWidth: 320 }}
          >
            {item.inputText || '（仅图片）'}
          </Typography.Paragraph>
        </Flex>
      ),
    },
    {
      title: '标题',
      dataIndex: 'title',
      ellipsis: true,
      render: (title: string | null) => title ?? '—',
    },
    {
      title: '平台',
      key: 'publish',
      width: 220,
      render: (_, item) => formatPublishLabel(item, false),
    },
    {
      title: '规格',
      key: 'spec',
      width: 110,
      render: (_, item) => `${item.durationSec} 秒 · ${item.aspectRatio}`,
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      render: (_, item) => <GenerationStatusTag generation={item} />,
    },
    {
      title: '操作',
      key: 'action',
      width: 120,
      render: (_, item) => (
        <Space size={0}>
          <Button type="link" size="small" onClick={() => onOpen(item.id)}>
            打开
          </Button>
          {item.renderId && (
            <Button type="link" size="small" onClick={() => item.renderId && onRate(item.renderId)}>
              打分
            </Button>
          )}
        </Space>
      ),
    },
  ]

  return (
    <Card
      title="生成记录"
      size="small"
      extra={
        <Button size="small" icon={<ReloadOutlined />} onClick={() => void refetch()}>
          刷新
        </Button>
      }
    >
      {error && (
        <Alert
          type="error"
          showIcon
          title={`读取生成记录失败：${getErrorMessage(error)}`}
          style={{ marginBottom: 12 }}
        />
      )}
      <Table
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={data?.items}
        loading={isFetching && !data}
        rowClassName={item => (item.id === selectedId ? 'ant-table-row-selected' : '')}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
        locale={{ emptyText: '还没有生成记录。' }}
      />
    </Card>
  )
}
