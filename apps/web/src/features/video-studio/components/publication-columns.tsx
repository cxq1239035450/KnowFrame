/**
 * @file 发布记录表格列
 * @description 定义“发布与数据”标签页的表格列（视频标题、投放位置、目标市场、状态、播放/点赞/评论/分享/互动率/完播率指标、更新时间与单条同步/重试/查看来源任务操作），交由 PublicationTab 绑定回调。
 */
import { findPublishMarket, type VideoPublication, VideoPublicationStatus } from '@knowframe/shared'
import { Button, Space, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { EMPTY_VALUE, formatCompactNumber, formatDateTime } from '@/lib/format'
import {
  canRetryPublication,
  formatPercent,
  placementLabel,
  publicationStatusBadge,
} from '../video-publication'

export interface PublicationColumnActions {
  syncingId: string | undefined
  retryingId: string | undefined
  onSyncOne: (id: string) => void
  onRetryOne: (id: string) => void
  onOpenTask: (generationId: string) => void
}

function metricColumn(
  title: string,
  pick: (publication: VideoPublication) => number | undefined,
): ColumnsType<VideoPublication>[number] {
  return {
    title,
    key: title,
    width: 80,
    align: 'right',
    render: (_: unknown, publication: VideoPublication) => formatCompactNumber(pick(publication)),
  }
}

export function buildPublicationColumns(
  actions: PublicationColumnActions,
): ColumnsType<VideoPublication> {
  return [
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
      width: 230,
      fixed: 'right',
      render: (_, publication) => (
        <Space size={0}>
          {publication.status === VideoPublicationStatus.PUBLISHED && (
            <Button
              type="link"
              size="small"
              loading={actions.syncingId === publication.id}
              disabled={Boolean(actions.syncingId) && actions.syncingId !== publication.id}
              onClick={() => actions.onSyncOne(publication.id)}
            >
              同步数据
            </Button>
          )}
          {canRetryPublication(publication) && (
            <Button
              type="link"
              size="small"
              loading={actions.retryingId === publication.id}
              onClick={() => actions.onRetryOne(publication.id)}
            >
              重新发布
            </Button>
          )}
          {publication.externalUrl && (
            <Typography.Link href={publication.externalUrl} target="_blank">
              打开
            </Typography.Link>
          )}
          {publication.generationId && (
            <Button
              type="link"
              size="small"
              onClick={() =>
                publication.generationId && actions.onOpenTask(publication.generationId)
              }
            >
              查看任务
            </Button>
          )}
        </Space>
      ),
    },
  ]
}
