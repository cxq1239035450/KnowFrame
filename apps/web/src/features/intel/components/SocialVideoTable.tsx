/**
 * @file 爆款内容列表
 * @description 按传入的筛选条件分页展示爆款内容：版位、标题（打开原内容）与发布账号、发布时间（相对时间，悬停显示具体时间，拿不到显示“未知”）、时长、播放 / 点赞 / 评论（拿不到的显示“—”）、内容标签（前 5 个，其余折叠为 +N）、数据依据；点击行打开详情。筛选条件变化时由上层用 key 重置分页。
 */
import type { SocialVideo, SocialVideoMetrics } from '@knowframe/shared'
import { Alert, Flex, Table, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { formatCompactNumber, formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useSocialVideos } from '../api/intel-social.api'
import {
  formatDuration,
  formatRelativeTime,
  splitTags,
  type VideoFilterQuery,
} from '../social-video'
import { PlacementTag, VideoSourceTag } from './SocialTags'

type Column = ColumnsType<SocialVideo>[number]

const TABLE_METRICS: { key: keyof SocialVideoMetrics; label: string }[] = [
  { key: 'views', label: '播放' },
  { key: 'likes', label: '点赞' },
  { key: 'comments', label: '评论' },
]

function metricColumn(key: keyof SocialVideoMetrics, title: string): Column {
  return {
    title,
    key,
    width: 80,
    align: 'right',
    render: (_, video) => formatCompactNumber(video.metrics[key]),
  }
}

function ContentTags({ tags }: { tags: readonly string[] }): React.JSX.Element {
  const { visible, hiddenCount } = splitTags(tags)
  return (
    <Flex gap={4} wrap>
      {visible.map(tag => (
        <Tag key={tag}>{tag}</Tag>
      ))}
      {hiddenCount > 0 && (
        <Tooltip title={tags.slice(visible.length).join('、')}>
          <Tag>+{hiddenCount}</Tag>
        </Tooltip>
      )}
    </Flex>
  )
}

const COLUMNS: ColumnsType<SocialVideo> = [
  {
    title: '版位',
    dataIndex: 'placement',
    width: 150,
    render: (placement: SocialVideo['placement']) => <PlacementTag placement={placement} />,
  },
  {
    title: '标题 / 账号',
    key: 'title',
    width: 280,
    render: (_, video) => (
      <Flex vertical gap={2}>
        <Typography.Link
          href={video.url}
          target="_blank"
          rel="noreferrer"
          ellipsis
          onClick={event => event.stopPropagation()}
        >
          {video.title || '（无标题）'}
        </Typography.Link>
        <Typography.Text type="secondary" ellipsis>
          {video.accountName}
        </Typography.Text>
      </Flex>
    ),
  },
  {
    title: '发布时间',
    dataIndex: 'publishedAt',
    width: 110,
    render: (publishedAt: string | null) =>
      publishedAt ? (
        <Tooltip title={formatDateTime(publishedAt)}>{formatRelativeTime(publishedAt)}</Tooltip>
      ) : (
        <Typography.Text type="secondary">未知</Typography.Text>
      ),
  },
  {
    title: '时长',
    dataIndex: 'durationSec',
    width: 80,
    align: 'right',
    render: (seconds: number | null) => formatDuration(seconds),
  },
  ...TABLE_METRICS.map(field => metricColumn(field.key, field.label)),
  {
    title: '内容标签',
    dataIndex: 'contentTags',
    render: (tags: string[]) => <ContentTags tags={tags} />,
  },
  {
    title: '数据依据',
    dataIndex: 'dataSource',
    width: 100,
    render: (source: SocialVideo['dataSource']) => <VideoSourceTag source={source} />,
  },
]

interface SocialVideoTableProps {
  query: VideoFilterQuery
  onOpen: (id: string) => void
  selectedId?: string
  size?: 'small' | 'middle'
  pageSize?: number
  emptyText: string
}

export function SocialVideoTable({
  query,
  onOpen,
  selectedId,
  size = 'middle',
  pageSize = 20,
  emptyText,
}: SocialVideoTableProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const { data, isFetching, error } = useSocialVideos({ ...query, page, pageSize })

  return (
    <Flex vertical gap={12}>
      {error && (
        <Alert type="error" showIcon title={`读取爆款内容失败：${getErrorMessage(error)}`} />
      )}
      <Table
        rowKey="id"
        size={size}
        columns={COLUMNS}
        dataSource={data?.items}
        loading={isFetching && !data}
        scroll={{ x: 1400 }}
        rowClassName={video => (video.id === selectedId ? 'ant-table-row-selected' : '')}
        onRow={video => ({ onClick: () => onOpen(video.id), style: { cursor: 'pointer' } })}
        pagination={{
          current: page,
          pageSize,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
          size: size === 'small' ? 'small' : undefined,
        }}
        locale={{ emptyText }}
      />
    </Flex>
  )
}
