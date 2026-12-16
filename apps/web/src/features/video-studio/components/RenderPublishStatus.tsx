/**
 * @file 成片发布状态
 * @description 成片列表中一行成片的发布状态标签（未发布 / 发布中 / 已发布 n 处 / 发布失败），悬停查看各投放位置的状态；优先使用整页批量查询结果，单行独立挂载时才单独请求。
 */
import type { VideoPublication } from '@knowframe/shared'
import { Tag, Tooltip } from 'antd'
import { useRenderPublications } from '../api/video-publication.api'
import {
  placementLabel,
  publicationStatusBadge,
  summarizeRenderPublications,
} from '../video-publication'

export interface RenderPublishStatusProps {
  renderId: string
  /** 列表页已按整页批量查询时传入，避免每行单独发起请求 */
  items?: readonly VideoPublication[]
  loading?: boolean
  failed?: boolean
}

export function RenderPublishStatus({
  renderId,
  items: batchedItems,
  loading,
  failed,
}: RenderPublishStatusProps): React.JSX.Element {
  const single = useRenderPublications(batchedItems === undefined ? renderId : undefined)
  const isLoading = batchedItems === undefined ? single.isLoading : Boolean(loading)
  const hasError =
    batchedItems === undefined ? Boolean(single.error || !single.data) : Boolean(failed)
  const list = batchedItems ?? single.data?.items ?? []
  if (isLoading) return <Tag>读取中…</Tag>
  if (hasError) return <Tag>—</Tag>
  const badge = summarizeRenderPublications(list)
  const tag = <Tag color={badge.color}>{badge.label}</Tag>
  if (list.length === 0) return tag
  return (
    <Tooltip
      title={list.map(item => (
        <div key={item.id}>
          {placementLabel(item.placement)}：{publicationStatusBadge(item).label}
        </div>
      ))}
    >
      {tag}
    </Tooltip>
  )
}
