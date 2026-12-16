/**
 * @file 画布智能分段列
 * @description 按当前拆分模式展示分镜、段间衔接和请求时长，联动预览及检视器，增删分镜进入分镜管理。
 */
import { EditOutlined } from '@ant-design/icons'
import { Fragment } from 'react'
import { Button, Empty } from 'antd'
import { VideoClipSplitMode, type VideoGeneration } from '@knowframe/shared'
import { CLIP_SPLIT_MODE_META } from '../video-clips'
import { useMaterialNeeds } from '../api/material-needs.api'
import { useReferenceImages } from '../api/reference-images.api'
import { useReviewSuggestions } from '../hooks/useReviewSuggestions'
import { useCanvasEdit } from './canvas-edit'
import { buildAssetLookup, buildShotPins, segmentsUsingAsset } from './canvas-lineage'
import { useCanvasPanel } from './canvas-panel'
import { buildCanvasSegments } from './canvas-segments'
import { SegmentCard } from './SegmentCard'
import { SegmentContinuityPill } from './SegmentContinuityPill'
import './segment-column.css'

interface Props {
  generation: VideoGeneration
  activeSegment?: string
  currentSec?: number
  onSelectSegment?: (key: string) => void
}

export function SegmentColumn({
  generation,
  activeSegment,
  currentSec,
  onSelectSegment,
}: Props): React.JSX.Element {
  const open = useCanvasPanel()
  const { editSegment, openSegmentModal, hoveredAssetId, reviewTracking } = useCanvasEdit()
  const { data: refSet } = useReferenceImages(generation.id)
  const { data: needSet } = useMaterialNeeds(generation.id)
  const fallbackTracking = useReviewSuggestions(generation)
  const pendingSuggestions = (reviewTracking ?? fallbackTracking).outstanding.pending

  const references = refSet?.references ?? []
  const assetLookup = buildAssetLookup(references)
  const shotPins = buildShotPins(generation.shots.length, pendingSuggestions, needSet?.items ?? [])
  const segments = buildCanvasSegments(generation.shots, generation.clipSplitMode)
  const lineageSegments = segmentsUsingAsset(segments, hoveredAssetId)
  const mode = generation.clipSplitMode ?? VideoClipSplitMode.SMART
  const modeLabel =
    mode === VideoClipSplitMode.SMART ? '智能分组' : CLIP_SPLIT_MODE_META[mode].label

  const select = (key: string, focusShotIndex?: number): void => {
    onSelectSegment?.(key)
    editSegment(key, focusShotIndex)
  }

  return (
    <section className="kf-canvas-col kf-segment-col">
      <header className="kf-canvas-col__head">
        <h2 className="kf-canvas-col__title">
          <span>02</span>智能分段与连续运镜
        </h2>
        <span className="kf-canvas-col__extra">
          {modeLabel} · {segments.length} 段
        </span>
      </header>
      <div className="kf-canvas-col__body">
        {segments.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="脚本还没有分镜，完成脚本后自动分段"
          />
        ) : (
          segments.map((segment, i) => (
            <Fragment key={segment.key}>
              {i > 0 && (
                <SegmentContinuityPill
                  generation={generation}
                  segment={segment}
                  references={references}
                />
              )}
              <SegmentCard
                generation={generation}
                segment={segment}
                previous={segments[i - 1]}
                active={segment.key === activeSegment}
                currentSec={currentSec}
                lineageActive={lineageSegments.has(segment.key)}
                assetLookup={assetLookup}
                shotPins={shotPins}
                onSelect={select}
                onDoubleClick={openSegmentModal}
              />
            </Fragment>
          ))
        )}
        <footer className="kf-segment-col__footer">
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => open({ view: 'story' })}
          >
            管理分镜
          </Button>
          <span>
            {generation.shots.length} 镜 / {segments.at(-1)?.endSec ?? 0}s
          </span>
        </footer>
      </div>
    </section>
  )
}
