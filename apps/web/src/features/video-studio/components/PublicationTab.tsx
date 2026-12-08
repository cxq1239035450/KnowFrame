/**
 * @file “发布与数据”标签页
 * @description 展示成片发布到各社媒投放位置的记录与数据：顶部汇总卡片，表格按平台、状态筛选并按最近提交 / 播放 / 互动率排序，展开行查看单条趋势；支持单条或全部手动同步数据、重新发布失败的记录，页面变为可见时自动同步超过 10 分钟未更新的数据。可由“视频列表”或发布对话框带上成片筛选进入。
 */
import { ReloadOutlined, SyncOutlined } from '@ant-design/icons'
import {
  findPublishMarket,
  PUBLISH_PLATFORMS,
  VIDEO_PUBLICATION_STALE_MINUTES,
  type PublishPlatform,
  type VideoPublication,
  VideoPublicationSort,
  VideoPublicationStatus,
} from '@knowframe/shared'
import {
  Alert,
  App,
  Button,
  Card,
  Flex,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { EMPTY_VALUE, formatCompactNumber, formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import {
  type PublicationFilters,
  useAutoSyncStaleMetrics,
  useRetryVideoPublication,
  useSyncVideoPublicationMetrics,
  useVideoPublications,
  useVideoPublicationStats,
} from '../api/video-publication.api'
import {
  canRetryPublication,
  formatPercent,
  PUBLICATION_STATUS_META,
  placementLabel,
  publicationStatusBadge,
} from '../video-publication'
import { PublicationStatsCards } from './PublicationStatsCards'
import { PublicationTrendPanel } from './PublicationTrendPanel'

const PAGE_SIZE = 20

const SORT_OPTIONS = [
  { value: VideoPublicationSort.RECENT, label: '最近提交' },
  { value: VideoPublicationSort.VIEWS, label: '播放量' },
  { value: VideoPublicationSort.ENGAGEMENT, label: '互动率' },
]

const STATUS_OPTIONS = Object.values(VideoPublicationStatus).map(value => ({
  value,
  label: PUBLICATION_STATUS_META[value].label,
}))

const PLATFORM_OPTIONS = PUBLISH_PLATFORMS.map(item => ({ value: item.id, label: item.label }))

interface PublicationTabProps {
  active: boolean
  renderId: string | undefined
  onClearRender: () => void
}

export function PublicationTab({
  active,
  renderId,
  onClearRender,
}: PublicationTabProps): React.JSX.Element {
  const { message } = App.useApp()
  const [page, setPage] = useState(1)
  const [platform, setPlatform] = useState<PublishPlatform>()
  const [status, setStatus] = useState<VideoPublicationStatus>()
  const [sort, setSort] = useState<VideoPublicationSort>(VideoPublicationSort.RECENT)
  const filters: PublicationFilters = { platform, status, renderId }
  const list = useVideoPublications({ ...filters, sort, page, pageSize: PAGE_SIZE })
  const stats = useVideoPublicationStats(filters)
  const autoSync = useAutoSyncStaleMetrics(active)
  const sync = useSyncVideoPublicationMetrics()
  const retry = useRetryVideoPublication()
  const [syncingId, setSyncingId] = useState<string>()

  const changeFilter =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value)
      setPage(1)
    }

  const syncAll = async (): Promise<void> => {
    try {
      const result = await sync.mutateAsync({ staleOnly: false })
      if (result.failed > 0) message.warning(`已同步 ${result.synced} 条，${result.failed} 条失败`)
      else message.success(`已同步 ${result.synced} 条已发布视频的数据`)
    } catch (error) {
      message.error(`同步失败：${getErrorMessage(error)}`)
    }
  }

  const syncOne = async (id: string): Promise<void> => {
    setSyncingId(id)
    try {
      const result = await sync.mutateAsync({ ids: [id], staleOnly: false })
      if (result.synced > 0) message.success('已同步最新数据')
      else message.warning('同步失败，请稍后再试')
    } catch (error) {
      message.error(`同步失败：${getErrorMessage(error)}`)
    } finally {
      setSyncingId(undefined)
    }
  }

  const retryOne = async (id: string): Promise<void> => {
    try {
      await retry.mutateAsync(id)
      message.success('已重新提交发布')
    } catch (error) {
      message.error(`重新发布失败：${getErrorMessage(error)}`)
    }
  }

  const metricColumn = (
    title: string,
    pick: (publication: VideoPublication) => number | undefined,
  ) => ({
    title,
    key: title,
    width: 80,
    align: 'right' as const,
    render: (_: unknown, publication: VideoPublication) => formatCompactNumber(pick(publication)),
  })

  const columns: ColumnsType<VideoPublication> = [
    {
      title: '视频',
      key: 'title',
      ellipsis: true,
      render: (_, publication) => (
        <strong>
          {publication.title?.trim() || `未命名视频 ${publication.renderId.slice(0, 8)}`}
        </strong>
      ),
    },
    {
      title: '投放位置',
      dataIndex: 'placement',
      width: 190,
      render: (_, publication) => placementLabel(publication.placement),
    },
    {
      title: '市场',
      dataIndex: 'market',
      width: 90,
      render: (_, publication) =>
        findPublishMarket(publication.market)?.label ?? publication.market,
    },
    {
      title: '状态',
      key: 'status',
      width: 110,
      render: (_, publication) => {
        const badge = publicationStatusBadge(publication)
        const tag = <Tag color={badge.color}>{badge.label}</Tag>
        return publication.error ? <Tooltip title={publication.error}>{tag}</Tooltip> : tag
      },
    },
    metricColumn('播放', p => p.metrics?.views),
    metricColumn('点赞', p => p.metrics?.likes),
    metricColumn('评论', p => p.metrics?.comments),
    metricColumn('分享', p => p.metrics?.shares),
    {
      title: '互动率',
      key: 'engagementRate',
      width: 80,
      align: 'right',
      render: (_, p) => formatPercent(p.metrics?.engagementRate, 2),
    },
    {
      title: '完播率',
      key: 'completionRate',
      width: 80,
      align: 'right',
      render: (_, p) => formatPercent(p.metrics?.completionRate),
    },
    {
      title: '数据更新',
      dataIndex: 'metricsUpdatedAt',
      width: 170,
      render: (value: string | null) => (value ? formatDateTime(value) : EMPTY_VALUE),
    },
    {
      title: '操作',
      key: 'action',
      width: 170,
      fixed: 'right',
      render: (_, publication) => (
        <Space size={0}>
          {publication.status === VideoPublicationStatus.PUBLISHED && (
            <Button
              type="link"
              size="small"
              loading={syncingId === publication.id}
              disabled={Boolean(syncingId) && syncingId !== publication.id}
              onClick={() => void syncOne(publication.id)}
            >
              同步数据
            </Button>
          )}
          {canRetryPublication(publication) && (
            <Button
              type="link"
              size="small"
              loading={retry.isPending && retry.variables === publication.id}
              onClick={() => void retryOne(publication.id)}
            >
              重新发布
            </Button>
          )}
          {publication.externalUrl && (
            <Typography.Link href={publication.externalUrl} target="_blank">
              打开
            </Typography.Link>
          )}
        </Space>
      ),
    },
  ]

  const error = list.error ?? stats.error

  return (
    <Flex vertical gap={12}>
      <PublicationStatsCards stats={stats.data} loading={stats.isLoading} />
      <Card
        size="small"
        title="发布记录"
        extra={
          <Space wrap>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {autoSync.syncing
                ? '正在同步过期数据…'
                : `打开本页时自动同步超过 ${VIDEO_PUBLICATION_STALE_MINUTES} 分钟未更新的数据`}
            </Typography.Text>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={() => void Promise.all([list.refetch(), stats.refetch()])}
            >
              刷新列表
            </Button>
            <Button
              size="small"
              type="primary"
              icon={<SyncOutlined />}
              loading={sync.isPending && !syncingId}
              disabled={Boolean(syncingId)}
              onClick={() => void syncAll()}
            >
              同步全部数据
            </Button>
          </Space>
        }
      >
        <Flex vertical gap={12}>
          <Flex gap={8} wrap align="center">
            <Select
              allowClear
              placeholder="全部平台"
              style={{ width: 140 }}
              value={platform}
              options={PLATFORM_OPTIONS}
              onChange={changeFilter(setPlatform)}
            />
            <Select
              allowClear
              placeholder="全部状态"
              style={{ width: 120 }}
              value={status}
              options={STATUS_OPTIONS}
              onChange={changeFilter(setStatus)}
            />
            <Select
              style={{ width: 140 }}
              value={sort}
              options={SORT_OPTIONS.map(option => ({ ...option, label: `按${option.label}` }))}
              onChange={changeFilter(setSort)}
            />
            {renderId && (
              <Tag closable onClose={onClearRender} color="geekblue">
                只看成片 {renderId.slice(0, 8)}
              </Tag>
            )}
          </Flex>
          {error && (
            <Alert type="error" showIcon title={`读取发布数据失败：${getErrorMessage(error)}`} />
          )}
          <Table
            rowKey="id"
            size="small"
            columns={columns}
            dataSource={list.data?.items}
            loading={list.isFetching && !list.data}
            scroll={{ x: 1450 }}
            expandable={{
              expandedRowRender: publication => <PublicationTrendPanel publication={publication} />,
              rowExpandable: publication => publication.status === VideoPublicationStatus.PUBLISHED,
            }}
            pagination={{
              current: page,
              pageSize: PAGE_SIZE,
              total: list.data?.total ?? 0,
              onChange: setPage,
              showSizeChanger: false,
            }}
            locale={{
              emptyText:
                '还没有发布记录。在“视频列表”或生成结果中点击“发布”，选择投放位置即可发布。',
            }}
          />
        </Flex>
      </Card>
    </Flex>
  )
}
