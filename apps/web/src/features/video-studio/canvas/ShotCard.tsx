/**
 * @file 画布视觉故事板单镜卡片
 * @description 显示镜头时间、手工拆段开关、审核图钉及单镜内容摘要（ShotCardSummary）；支持拖入参考图选择资源角色绑定。
 */
import { ScissorOutlined } from '@ant-design/icons'
import {
  isLiveFootageShot,
  VideoClipSplitMode,
  type VideoGeneration,
  VideoResourceKind,
} from '@knowframe/shared'
import { App, Button, Flex, Popover, Tooltip, Typography } from 'antd'
import { useId, useState } from 'react'
import { RESOURCE_LABELS } from '../shot-resources'
import { DRAG_REFERENCE_MIME } from './AssetReferenceCard'
import { canvasBindBlock, canvasEditBlock } from './canvas-draft'
import { type DraggedReferencePayload, useCanvasEdit } from './canvas-edit'
import { isAssetUsedByShot, type CanvasAssetRef, type ShotPinSummary } from './canvas-lineage'
import type { CanvasShot } from './canvas-segments'
import { ShotCardSummary } from './ShotCardSummary'
import { ShotPinBadges } from './ShotPinBadges'
import { useCanvasDraftSave } from './useCanvasDraftSave'

const RESOURCE_KINDS: readonly VideoResourceKind[] = [
  VideoResourceKind.SCENE,
  VideoResourceKind.PROP,
  VideoResourceKind.PERSON,
]

export interface ShotCardProps {
  generation: VideoGeneration
  shot: CanvasShot
  assetLookup: ReadonlyMap<string, CanvasAssetRef>
  pin: ShotPinSummary | undefined
  active: boolean
  onDoubleClick: () => void
  onSelectShot: (shotIndex: number) => void
}

export function ShotCard({
  generation,
  shot,
  assetLookup,
  pin,
  active,
  onDoubleClick,
  onSelectShot,
}: ShotCardProps): React.JSX.Element {
  const { message } = App.useApp()
  const { hoveredAssetId, draggingAsset } = useCanvasEdit()
  const selectId = useId()
  const { saving, save } = useCanvasDraftSave(generation)
  const [dragOver, setDragOver] = useState(false)
  const [dropped, setDropped] = useState<DraggedReferencePayload>()
  const blocked = canvasEditBlock(generation)
  const smart = (generation.clipSplitMode ?? VideoClipSplitMode.SMART) === VideoClipSplitMode.SMART
  const lineageHit = Boolean(hoveredAssetId && isAssetUsedByShot(shot.shot, hoveredAssetId))
  const liveFootage = isLiveFootageShot(shot.shot)
  const bindBlocked = canvasBindBlock(generation, shot.index)
  const dropDisabled =
    Boolean(blocked) || Boolean(bindBlocked) || Boolean(draggingAsset?.isAiGenerated && liveFootage)

  const bindAs = async (kind: VideoResourceKind): Promise<void> => {
    if (!dropped) return
    const asset = dropped
    setDropped(undefined)
    const ok = await save({
      bindResource: {
        shotIndex: shot.index,
        resource: { kind, name: asset.name, imageId: asset.imageId },
        isAiGenerated: asset.isAiGenerated,
      },
    })
    if (ok)
      message.success(`已将 ${asset.code} 绑定到 S${shot.index + 1}（${RESOURCE_LABELS[kind]}）`)
  }

  const toggleSplit = (): void => {
    void save({
      shotGroups: [{ index: shot.index, startNewGroup: !shot.shot.startNewGroup }],
    })
  }

  const cardNode = (
    <div
      data-shot-index={shot.index}
      className={
        'kf-segment-shot' +
        (active ? ' kf-segment-shot--active' : '') +
        (lineageHit ? ' kf-segment-shot--lineage' : '') +
        (draggingAsset && !dropDisabled ? ' kf-segment-shot--drop-ready' : '') +
        (dragOver ? ' kf-segment-shot--drop-over' : '')
      }
      onDragOver={event => {
        if (!event.dataTransfer.types.includes(DRAG_REFERENCE_MIME) || Boolean(blocked)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = dropDisabled ? 'none' : 'copy'
        if (!dragOver) setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={event => {
        setDragOver(false)
        const raw = event.dataTransfer.getData(DRAG_REFERENCE_MIME)
        if (!draggingAsset || raw !== JSON.stringify(draggingAsset)) return
        event.preventDefault()
        event.stopPropagation()
        if (blocked || bindBlocked) {
          message.warning(blocked || bindBlocked)
          return
        }
        if (draggingAsset.isAiGenerated && liveFootage) {
          message.warning('该镜头标注【需实拍素材】，不能绑定 AI 生成参考图')
          return
        }
        setDropped(draggingAsset)
      }}
    >
      <div className="kf-segment-shot__head">
        <label className="kf-segment-shot__title" htmlFor={selectId}>
          <strong>S{shot.index + 1}</strong> {shot.startSec}–{shot.endSec}s
        </label>
        <Flex align="center" gap={3} wrap justify="end">
          <ShotPinBadges generation={generation} shotIndex={shot.index} pin={pin} />
          {smart && shot.index > 0 && !blocked && (
            <Tooltip
              title={
                shot.shot.startNewGroup
                  ? '已设为手工新起一段，点击可并回智能分组'
                  : '从此镜拆分为新的一段'
              }
            >
              <button
                type="button"
                disabled={saving}
                aria-label={
                  shot.shot.startNewGroup
                    ? `取消镜头 S${shot.index + 1} 手工拆段`
                    : `从镜头 S${shot.index + 1} 拆分为新分段`
                }
                className={
                  'kf-shot-split-btn' +
                  (shot.shot.startNewGroup ? ' kf-shot-split-btn--active' : '')
                }
                onClick={toggleSplit}
              >
                <ScissorOutlined />
              </button>
            </Tooltip>
          )}
        </Flex>
      </div>

      <button
        id={selectId}
        className="kf-segment-shot__select"
        type="button"
        aria-pressed={active}
        aria-label={`查看镜头 S${shot.index + 1}`}
        onClick={() => onSelectShot(shot.index)}
        onDoubleClick={onDoubleClick}
      >
        <ShotCardSummary shot={shot} assetLookup={assetLookup} />
      </button>
    </div>
  )

  if (!dropped) return cardNode

  return (
    <Popover
      open
      onOpenChange={next => {
        if (!next) setDropped(undefined)
      }}
      placement="top"
      content={
        <Flex vertical gap={6} onClick={event => event.stopPropagation()} style={{ maxWidth: 240 }}>
          <Typography.Text style={{ fontSize: 12 }}>
            将 <strong>{dropped.code}</strong>「{dropped.name}」绑定到 S{shot.index + 1} 为：
          </Typography.Text>
          <Flex gap={6}>
            {RESOURCE_KINDS.map(kind => (
              <Button
                key={kind}
                size="small"
                type={kind === VideoResourceKind.SCENE ? 'primary' : 'default'}
                loading={saving}
                onClick={() => void bindAs(kind)}
              >
                {RESOURCE_LABELS[kind]}
              </Button>
            ))}
          </Flex>
        </Flex>
      }
    >
      {cardNode}
    </Popover>
  )
}
