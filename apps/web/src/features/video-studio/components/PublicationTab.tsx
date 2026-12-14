/**
 * @file “发布与数据”标签页
 * @description 成片与发布页的发布记录与数据：顶部汇总卡片，表格按平台、状态筛选并按最近提交 / 播放 / 互动率排序，展开行查看单条趋势，可返回来源任务；支持单条或全部手动同步数据、重新发布失败的记录，页面变为可见时自动同步超过 10 分钟未更新的数据（说明收在问号提示中）。没有记录时引导去成片列表发布。
 */
import { ReloadOutlined, SyncOutlined } from '@ant-design/icons'
import {
  PUBLISH_PLATFORMS,
  VIDEO_PUBLICATION_STALE_MINUTES,
  type PublishPlatform,
  VideoPublicationSort,
  VideoPublicationStatus,
} from '@knowframe/shared'
import { Alert, App, Button, Card, Empty, Flex, Select, Space, Table, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { HelpTip } from '@/components/HelpTip'
import { getErrorMessage } from '@/lib/request'
import {
  type PublicationFilters,
  useAutoSyncStaleMetrics,
  useRetryVideoPublication,
  useSyncVideoPublicationMetrics,
  useVideoPublications,
  useVideoPublicationStats,
} from '../api/video-publication.api'
import { PUBLICATION_STATUS_META } from '../video-publication'
import { videoWorkflowUrl } from '../video-workflow'
import { buildPublicationColumns } from './publication-columns'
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
  onGoVideos: () => void
}

export function PublicationTab({
  active,
  renderId,
  onClearRender,
  onGoVideos,
}: PublicationTabProps): React.JSX.Element {
  const { message } = App.useApp()
  const navigate = useNavigate()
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
    (value: T): void => {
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

  const columns = buildPublicationColumns({
    syncingId,
    retryingId: retry.isPending ? retry.variables : undefined,
    onSyncOne: id => void syncOne(id),
    onRetryOne: id => void retryOne(id),
    onOpenTask: id => void navigate(videoWorkflowUrl('edit', id)),
  })
  const error = list.error ?? stats.error

  return (
    <Flex vertical gap={12}>
      <PublicationStatsCards stats={stats.data} loading={stats.isLoading} />
      <Card
        size="small"
        title="发布记录"
        extra={
          <Space wrap>
            {autoSync.syncing ? (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                正在同步过期数据…
              </Typography.Text>
            ) : (
              <HelpTip
                title={`打开本页时自动同步超过 ${VIDEO_PUBLICATION_STALE_MINUTES} 分钟未更新的数据`}
              />
            )}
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
            scroll={{ x: 1510 }}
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
              emptyText: (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有发布记录。">
                  <Button type="primary" onClick={onGoVideos}>
                    去成片列表
                  </Button>
                </Empty>
              ),
            }}
          />
        </Flex>
      </Card>
    </Flex>
  )
}
