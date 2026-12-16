/**
 * @file 画布分段容器卡片
 * @description 显示分段时间、请求时长与段内分镜。标题、分镜和视频参考使用各自的操作入口，相互独立。
 */
import { EllipsisOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import type { VideoGeneration } from '@knowframe/shared'
import type { CanvasAssetRef, ShotPinSummary } from './canvas-lineage'
import { formatClock, segmentSummary, type CanvasSegment } from './canvas-segments'
import { ShotCard } from './ShotCard'
import { SegmentVideoReference } from './SegmentVideoReference'

interface Props {
  generation: VideoGeneration
  segment: CanvasSegment
  previous?: CanvasSegment
  active: boolean
  currentSec?: number
  lineageActive?: boolean
  assetLookup: ReadonlyMap<string, CanvasAssetRef>
  shotPins: ReadonlyMap<number, ShotPinSummary>
  onSelect?: (key: string, focusShotIndex?: number) => void
  onDoubleClick?: (key: string) => void
}

export function SegmentCard({
  generation,
  segment,
  previous,
  active,
  currentSec,
  lineageActive,
  assetLookup,
  shotPins,
  onSelect,
  onDoubleClick,
}: Props): React.JSX.Element {
  const select = (focusShotIndex?: number): void => onSelect?.(segment.key, focusShotIndex)
  const openDetail = (): void => onDoubleClick?.(segment.key)
  const selectedSec = currentSec ?? segment.startSec
  return (
    <article
      data-segment-key={segment.key}
      data-wire-in={`col2-${segment.key}`}
      data-wire-out={`col2-${segment.key}`}
      className={
        'kf-canvas-card kf-segment-card' +
        (active ? ' kf-canvas-card--active' : '') +
        (lineageActive ? ' kf-segment-card--lineage' : '')
      }
    >
      <div className="kf-canvas-card__head">
        <button
          type="button"
          className="kf-segment-card__select"
          aria-pressed={active}
          onClick={() => select()}
          onDoubleClick={openDetail}
        >
          <span className="kf-segment-card__label">{segment.label}</span>
          <strong>
            {formatClock(segment.startSec)} – {formatClock(segment.endSec)}
          </strong>
          <span className="kf-segment-card__summary">{segmentSummary(segment, previous)}</span>
        </button>
        {onDoubleClick && (
          <Button
            size="small"
            type="text"
            aria-label={`查看分段 ${segment.label} 详情`}
            title="查看分段详情"
            icon={<EllipsisOutlined />}
            onClick={openDetail}
          />
        )}
      </div>
      <div className="kf-segment-card__grid">
        {segment.shots.map(shot => (
          <ShotCard
            key={shot.index}
            generation={generation}
            shot={shot}
            assetLookup={assetLookup}
            pin={shotPins.get(shot.index)}
            active={active && shot.startSec <= selectedSec && selectedSec < shot.endSec}
            onSelectShot={select}
            onDoubleClick={openDetail}
          />
        ))}
      </div>
      <SegmentVideoReference segment={segment} />
    </article>
  )
}
