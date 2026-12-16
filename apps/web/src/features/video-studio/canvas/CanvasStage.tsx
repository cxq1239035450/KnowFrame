/**
 * @file 视频生成画布视口
 * @description 布局四列节点与依赖线，管理缩放后的漫游与小地图，操作栏留在视口外。
 */
import { useRef } from 'react'
import type { VideoGeneration } from '@knowframe/shared'
import type { CanvasSegment } from './canvas-segments'
import type { CanvasViewportController } from './useCanvasViewport'
import { CanvasReferencePool } from './CanvasReferencePool'
import { AssetColumn } from './AssetColumn'
import { CanvasMinimap } from './CanvasMinimap'
import { CanvasWireOverlay } from './CanvasWireOverlay'
import { PreviewColumn } from './PreviewColumn'
import { ReviewClipsColumn } from './ReviewClipsColumn'
import { SegmentColumn } from './SegmentColumn'

interface Props {
  generation: VideoGeneration
  viewport: CanvasViewportController
  showMinimap: boolean
  segments: CanvasSegment[]
  activeSegment?: CanvasSegment
  currentSec?: number
  selectedClipIds: string[]
  onSelectClip: (index: number, id: string) => void
  onSelect: (key: string) => void
  selectAt: (sec: number) => void
  hoveredAssetId?: string
  revisionKey: string
}
export function CanvasStage({
  generation,
  viewport,
  showMinimap,
  segments,
  activeSegment,
  currentSec,
  selectedClipIds,
  onSelectClip,
  onSelect,
  selectAt,
  hoveredAssetId,
  revisionKey,
}: Props): React.JSX.Element {
  const {
    stageRef,
    worldRef,
    stageSize,
    worldSize,
    scale,
    pan,
    panning,
    columnsWidth,
    panToMinimapRatio,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onClickCapture,
  } = viewport
  const columnsRef = useRef<HTMLDivElement>(null)
  return (
    <div
      ref={stageRef}
      className={'kf-canvas-stage' + (panning ? ' kf-canvas-stage--panning' : '')}
      style={{
        ...{ '--kf-viewport-height': stageSize.height / scale + 'px' },
        backgroundPosition: `${pan.x}px ${pan.y}px`,
        backgroundSize: `${Math.max(12, Math.round(20 * scale))}px ${Math.max(12, Math.round(20 * scale))}px`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}
      onFocusCapture={viewport.onFocusCapture}
    >
      <div
        ref={worldRef}
        className="kf-canvas-world"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
        }}
      >
        <div ref={columnsRef} className="kf-canvas-columns" style={{ width: columnsWidth }}>
          <AssetColumn
            generation={generation}
            videoReference={<CanvasReferencePool segments={segments} active={activeSegment} />}
          />
          <div className="kf-canvas-wire-slot" aria-hidden="true" />
          <SegmentColumn
            currentSec={currentSec}
            generation={generation}
            activeSegment={activeSegment?.key}
            onSelectSegment={onSelect}
          />
          <div className="kf-canvas-wire-slot" aria-hidden="true" />
          <ReviewClipsColumn
            generation={generation}
            selectedClipIds={selectedClipIds}
            onSelectClip={onSelectClip}
          />
          <div className="kf-canvas-wire-slot" aria-hidden="true" />
          <PreviewColumn
            generation={generation}
            currentSec={currentSec}
            selectedClipIds={selectedClipIds}
            onPreviewSegment={selectAt}
          />
          <CanvasWireOverlay
            containerRef={columnsRef}
            scale={scale}
            segments={segments}
            shots={generation.shots}
            activeSegmentKey={activeSegment?.key}
            hoveredAssetId={hoveredAssetId}
            revisionKey={revisionKey}
          />
        </div>
      </div>

      {showMinimap && (
        <CanvasMinimap
          pan={pan}
          stage={stageSize}
          world={worldSize}
          scale={scale}
          onJump={panToMinimapRatio}
        />
      )}
    </div>
  )
}
