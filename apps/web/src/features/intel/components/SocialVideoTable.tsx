/**
 * @file 爆款内容列表
 * @description 按传入的筛选条件分页展示爆款内容：版位、标题（按钮打开详情，键盘可操作，悬停显示完整标题）与发布账号（图标打开原内容）、发布时间（相对时间，悬停显示具体时间，拿不到显示“未知”）与时长、播放 / 点赞 / 评论（拿不到的显示“—”）、内容标签（一行最多 2 个，其余折叠为 +N 并悬停显示）、数据依据与视频拆解状态（拆解进行中时自动刷新；批次采集中可轮询列表，显示边采边存的内容）；点击行或标题打开详情。列宽按 1280 宽屏不出现横向滚动设计。筛选条件变化时由上层用 key 重置分页。
 */
import { ExportOutlined } from '@ant-design/icons'
import type { SocialVideo, SocialVideoMetrics, VideoAnalysis } from '@knowframe/shared'
import { Alert, Button, Flex, Table, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo, useState } from 'react'
import { AnalysisStatusTag } from '@/components/video-analysis/AnalysisStatusTag'
import { formatCompactNumber, formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useSocialVideos } from '../api/intel-social.api'
import { useSocialBreakdowns } from '../api/social-breakdown.api'
import { indexBreakdowns } from '../social-breakdown'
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

const VISIBLE_TAG_COUNT = 2
const TAGS_COLUMN_WIDTH = 180
/** 各列宽度之和加标题列的最小宽度；容器更窄时才横向滚动 */
const TABLE_SCROLL_X = 940

const ONE_LINE: React.CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

function metricColumn(key: keyof SocialVideoMetrics, title: string): Column {
  return {
    title,
    key,
    width: 64,
    align: 'right',
    render: (_, video) => formatCompactNumber(video.metrics[key]),
  }
}

function ContentTags({ tags }: { tags: readonly string[] }): React.JSX.Element {
  if (tags.length === 0) return <Typography.Text type="secondary">—</Typography.Text>
  const { visible, hiddenCount } = splitTags(tags, VISIBLE_TAG_COUNT)
  return (
    <Flex gap={4} wrap={false} style={{ overflow: 'hidden' }}>
      {visible.map(tag => (
        <Tooltip key={tag} title={tag}>
          <Tag style={{ ...ONE_LINE, maxWidth: 72, marginInlineEnd: 0 }}>{tag}</Tag>
        </Tooltip>
      ))}
      {hiddenCount > 0 && (
        <Tooltip title={tags.slice(visible.length).join('、')}>
          <Tag style={{ marginInlineEnd: 0 }}>+{hiddenCount}</Tag>
        </Tooltip>
      )}
    </Flex>
  )
}

function TitleCell({
  video,
  onOpen,
}: {
  video: SocialVideo
  onOpen: (id: string) => void
}): React.JSX.Element {
  const title = video.title || '（无标题）'
  return (
    <Flex vertical gap={2} style={{ minWidth: 0 }}>
      <Tooltip title={title} placement="topLeft">
        <Button
          type="link"
          size="small"
          style={{ padding: 0, height: 'auto', maxWidth: '100%', justifyContent: 'flex-start' }}
          onClick={event => {
            event.stopPropagation()
            onOpen(video.id)
          }}
        >
          <span style={ONE_LINE}>{title}</span>
        </Button>
      </Tooltip>
      <Flex gap={6} align="center" style={{ minWidth: 0 }}>
        <Typography.Text type="secondary" style={ONE_LINE}>
          {video.accountName}
        </Typography.Text>
        <Tooltip title="打开原内容">
          <Typography.Link
            href={video.url}
            target="_blank"
            rel="noreferrer"
            aria-label="打开原内容"
            onClick={event => event.stopPropagation()}
          >
            <ExportOutlined />
          </Typography.Link>
        </Tooltip>
      </Flex>
    </Flex>
  )
}

function buildColumns(
  onOpen: (id: string) => void,
  breakdowns: ReadonlyMap<string, VideoAnalysis>,
): ColumnsType<SocialVideo> {
  return [
    {
      title: '版位',
      dataIndex: 'placement',
      width: 140,
      render: (placement: SocialVideo['placement']) => <PlacementTag placement={placement} />,
    },
    {
      title: '标题 / 账号',
      key: 'title',
      render: (_, video) => <TitleCell video={video} onOpen={onOpen} />,
    },
    {
      title: '发布 / 时长',
      key: 'published',
      width: 100,
      render: (_, video) => (
        <Flex vertical gap={2}>
          {video.publishedAt ? (
            <Tooltip title={formatDateTime(video.publishedAt)}>
              <span>{formatRelativeTime(video.publishedAt)}</span>
            </Tooltip>
          ) : (
            <Typography.Text type="secondary">未知</Typography.Text>
          )}
          <Typography.Text type="secondary">{formatDuration(video.durationSec)}</Typography.Text>
        </Flex>
      ),
    },
    ...TABLE_METRICS.map(field => metricColumn(field.key, field.label)),
    {
      title: '内容标签',
      dataIndex: 'contentTags',
      width: TAGS_COLUMN_WIDTH,
      render: (tags: string[]) => <ContentTags tags={tags} />,
    },
    {
      title: '依据 / 拆解',
      key: 'source',
      width: 112,
      render: (_, video) => {
        const analysis = breakdowns.get(video.id)
        return (
          <Flex vertical gap={4} align="flex-start">
            <VideoSourceTag source={video.dataSource} />
            {analysis ? (
              <AnalysisStatusTag analysis={analysis} />
            ) : (
              <Typography.Text type="secondary">未拆解</Typography.Text>
            )}
          </Flex>
        )
      },
    },
  ]
}

interface SocialVideoTableProps {
  query: VideoFilterQuery
  onOpen: (id: string) => void
  selectedId?: string
  size?: 'small' | 'middle'
  pageSize?: number
  emptyText: React.ReactNode
  /** 批次仍在采集中、内容边采边存时轮询列表 */
  poll?: boolean
}

export function SocialVideoTable({
  query,
  onOpen,
  selectedId,
  size = 'middle',
  pageSize = 20,
  emptyText,
  poll = false,
}: SocialVideoTableProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const { data, isFetching, error } = useSocialVideos({ ...query, page, pageSize }, { poll })
  const ids = useMemo(() => data?.items.map(video => video.id) ?? [], [data])
  const breakdowns = useSocialBreakdowns(ids)
  const columns = useMemo(
    () => buildColumns(onOpen, indexBreakdowns(breakdowns.data?.items)),
    [onOpen, breakdowns.data],
  )

  return (
    <Flex vertical gap={12}>
      {error && (
        <Alert type="error" showIcon title={`读取爆款内容失败：${getErrorMessage(error)}`} />
      )}
      <Table
        rowKey="id"
        size={size}
        columns={columns}
        dataSource={data?.items}
        loading={isFetching && !data}
        tableLayout="fixed"
        scroll={{ x: TABLE_SCROLL_X }}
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
