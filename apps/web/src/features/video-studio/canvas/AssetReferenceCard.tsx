/**
 * @file 画布实拍与参考素材池卡片
 * @description 展示首帧状态、图片来源与参考图用量。悬停和聚焦显示关联镜头，支持将参考图拖到分镜绑定。
 */
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoReferenceOrigin,
  type VideoGeneration,
} from '@knowframe/shared'
import { Image, Skeleton, Tag, Tooltip } from 'antd'
import { useRef } from 'react'
import type React from 'react'
import { useReferenceImages } from '../api/reference-images.api'
import { referenceImageLabel } from '../reference-images'
import { AssetLoadError } from './AssetLoadError'
import { AssetQuickPopover } from './AssetQuickPopover'
import { canvasEditBlock } from './canvas-draft'
import { useCanvasEdit, type DraggedReferencePayload } from './canvas-edit'
import { ReferenceQuick } from './ReferenceQuick'

export const DRAG_REFERENCE_MIME = 'application/x-knowframe-ref'
const VISIBLE_IMAGES = 6

export function AssetReferenceCard({
  generation,
  onEdit,
}: {
  generation: VideoGeneration
  onEdit: () => void
}): React.JSX.Element {
  const { data: set, isLoading, isError, error, refetch } = useReferenceImages(generation.id)
  const { hoveredAssetId, setHoveredAssetId, setDraggingAsset } = useCanvasEdit()
  const justDragged = useRef(false)
  const references = set?.references ?? []
  const hidden = Math.max(0, references.length - VISIBLE_IMAGES)
  const locked = Boolean(canvasEditBlock(generation))

  return (
    <div className="kf-canvas-card" data-wire-out="col1-refs">
      <div className="kf-canvas-card__head">
        <span className="kf-canvas-card__title">实拍与参考素材</span>
        {!isError && !isLoading && (
          <>
            <span className="kf-asset-count">
              {references.length} / {VIDEO_MAX_REFERENCE_IMAGES}
            </span>
            <AssetQuickPopover
              label="管理素材"
              hint={`参考图 ${references.length}/${VIDEO_MAX_REFERENCE_IMAGES} · 名称可点击修改`}
              onDetail={onEdit}
            >
              <ReferenceQuick generation={generation} />
            </AssetQuickPopover>
          </>
        )}
      </div>
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 2 }} title={false} />
      ) : isError ? (
        <AssetLoadError label="参考图" error={error} refetch={refetch} />
      ) : references.length === 0 ? (
        <div className="kf-asset-empty kf-asset-grid__empty">还没有参考图</div>
      ) : (
        <Image.PreviewGroup>
          <div className="kf-asset-grid">
            {references.slice(0, VISIBLE_IMAGES).map((image, index) => {
              const code = `R${index + 1}`
              const name = referenceImageLabel(image, index)
              const isAi = image.origin === VideoReferenceOrigin.AI_GENERATED
              const active = hoveredAssetId === image.id
              const payload: DraggedReferencePayload = {
                imageId: image.id,
                code,
                name,
                isAiGenerated: isAi,
              }
              return (
                <Tooltip
                  key={image.id}
                  title={
                    locked
                      ? `${code} · ${name}`
                      : `${code} · ${name}（悬停查看关联分镜，拖到分镜卡可直接配图）`
                  }
                >
                  <figure
                    data-asset-id={image.id}
                    draggable={!locked}
                    tabIndex={0}
                    className={
                      'kf-asset-grid__item' + (active ? ' kf-asset-grid__item--active' : '')
                    }
                    onMouseEnter={() => setHoveredAssetId?.(image.id)}
                    onMouseLeave={() => setHoveredAssetId?.(undefined)}
                    onFocus={() => setHoveredAssetId?.(image.id)}
                    onBlur={() => setHoveredAssetId?.(undefined)}
                    onDragStart={event => {
                      justDragged.current = true
                      event.dataTransfer.effectAllowed = 'copy'
                      event.dataTransfer.setData(DRAG_REFERENCE_MIME, JSON.stringify(payload))
                      setDraggingAsset?.(payload)
                    }}
                    onDragEnd={() => {
                      setDraggingAsset?.(undefined)
                      window.setTimeout(() => {
                        justDragged.current = false
                      }, 160)
                    }}
                    onClickCapture={event => {
                      if (!justDragged.current) return
                      event.stopPropagation()
                      event.preventDefault()
                    }}
                  >
                    <div className="kf-asset-grid__thumb-wrap">
                      <Image
                        src={image.imageUrl}
                        alt={`${code} ${name}`}
                        preview={{ mask: '放大' }}
                      />
                      <span className="kf-asset-grid__code">{code}</span>
                      {isAi && <span className="kf-asset-grid__ai">AI</span>}
                    </div>
                    <figcaption>{name}</figcaption>
                  </figure>
                </Tooltip>
              )
            })}
          </div>
        </Image.PreviewGroup>
      )}
      {!isError && (set?.firstFrame || hidden > 0) && (
        <div className="kf-asset-row">
          {set?.firstFrame && (
            <Tag color="green" variant="filled">
              已设首帧
            </Tag>
          )}
          {hidden > 0 && <span className="kf-canvas-meta">另有 {hidden} 张</span>}
        </div>
      )}
    </div>
  )
}
