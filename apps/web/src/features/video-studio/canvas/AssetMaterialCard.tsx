/**
 * @file 画布 AI 素材拓展卡片
 * @description 只收起已成功加入参考图且无需进一步处理的需求，保留目标分镜定位、版本、失败原因及单张重试入口。
 */
import { DownOutlined, UpOutlined } from '@ant-design/icons'
import {
  VideoMaterialNeedStatus,
  type VideoGeneration,
  type VideoMaterialNeed,
} from '@knowframe/shared'
import { Button, Skeleton } from 'antd'
import { useState } from 'react'
import { useMaterialNeeds } from '../api/material-needs.api'
import { useRetryMaterialNeed } from '../hooks/useRetryMaterialNeed'
import { hasVersionInFlight } from '../material-versions'
import { AssetNeedItem } from './AssetNeedItem'
import { AssetLoadError } from './AssetLoadError'
import { AssetQuickPopover } from './AssetQuickPopover'
import { MaterialQuick } from './MaterialQuick'

function canCollapse(need: VideoMaterialNeed): boolean {
  return (
    need.status === VideoMaterialNeedStatus.COMPLETED &&
    Boolean(need.imageUrl) &&
    !need.note &&
    !hasVersionInFlight(need) &&
    need.versions.at(-1)?.status !== VideoMaterialNeedStatus.FAILED
  )
}

export function AssetMaterialCard({
  generation,
  onEdit,
}: {
  generation: VideoGeneration
  onEdit: () => void
}): React.JSX.Element {
  const { data: set, isLoading, isError, error, refetch } = useMaterialNeeds(generation.id)
  const retry = useRetryMaterialNeed(generation)
  const [expanded, setExpanded] = useState(false)
  const items = set?.items ?? []
  const failedCount = items.filter(item => item.status === VideoMaterialNeedStatus.FAILED).length
  const collapsed = items.filter(canCollapse).length
  const visible = expanded ? items : items.filter(item => !canCollapse(item))
  return (
    <div className="kf-canvas-card">
      <div className="kf-canvas-card__head">
        <span className="kf-canvas-card__title">AI 素材拓展</span>
        {!isLoading && !isError && (
          <>
            <span className="kf-asset-count">{items.length} 项</span>
            {set?.proposing && <span className="kf-canvas-meta">分析中</span>}
            {failedCount > 0 && <span className="kf-asset-failed-count">{failedCount} 项失败</span>}
            {collapsed > 0 && (
              <Button
                size="small"
                type="text"
                aria-label={expanded ? '收起已完成素材' : '展开已完成素材'}
                aria-expanded={expanded}
                icon={expanded ? <UpOutlined /> : <DownOutlined />}
                onClick={() => setExpanded(value => !value)}
              />
            )}
          </>
        )}
      </div>
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 2 }} title={false} />
      ) : isError ? (
        <AssetLoadError label="素材需求" error={error} refetch={refetch} />
      ) : (
        <>
          {set?.proposalError && <div className="kf-asset-failed-count">{set.proposalError}</div>}
          {!items.length && !set?.proposalError && !set?.proposing && (
            <span className="kf-canvas-meta">还没有素材拓展需求</span>
          )}
          {visible.length > 0 && (
            <div className="kf-asset-needs">
              {visible.map(need => (
                <AssetNeedItem key={need.id} generation={generation} need={need} retry={retry} />
              ))}
            </div>
          )}
          <div className="kf-asset-row">
            <span className="kf-canvas-meta">
              {collapsed > 0 && `已加入参考图 ${collapsed} 项`}
            </span>
            <AssetQuickPopover
              label="管理素材拓展"
              hint="逐项编辑需求请进入精细操作"
              onDetail={onEdit}
            >
              <MaterialQuick generation={generation} />
            </AssetQuickPopover>
          </div>
        </>
      )}
    </div>
  )
}
