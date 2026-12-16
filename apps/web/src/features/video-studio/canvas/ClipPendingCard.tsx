/**
 * @file 画布待生成分段清单
 * @description 按实际分镜范围展示各段时间、时长和最新请求状态，已有成功版本的段由版本卡单独展示。
 */
import { VideoClipStatus, videoSegmentLabel } from '@knowframe/shared'
import { Tag, Tooltip } from 'antd'
import { formatSec } from '../shots'
import { CLIP_STATUS_LABELS } from '../video-clips'
import { type ClipSlot, slotTitle } from './review-clips'

function PendingStatus({ slot }: { slot: ClipSlot }): React.JSX.Element {
  const clip = slot.latest
  const status = clip?.status
  const missing = status === VideoClipStatus.SUCCEEDED
  const color =
    missing || status === VideoClipStatus.FAILED
      ? 'error'
      : status === VideoClipStatus.UNKNOWN
        ? 'warning'
        : 'processing'
  return (
    <Tooltip title={clip?.error}>
      <Tag variant="filled" color={color}>
        {missing ? '素材不可用' : status ? CLIP_STATUS_LABELS[status] : '待生成'}
      </Tag>
    </Tooltip>
  )
}

export function ClipPendingCard({
  slots,
  seconds,
}: {
  slots: readonly ClipSlot[]
  seconds: number
}): React.JSX.Element {
  return (
    <div className="kf-clip-pending" data-wire-out="col3-pending">
      {slots.map(slot => (
        <div key={slot.order} className="kf-clip-pending__item">
          <div>
            <strong>{slotTitle(slot)}</strong>
            <div className="kf-canvas-meta">
              {videoSegmentLabel(slot.segment)} · {formatSec(slot.seconds)}
            </div>
          </div>
          <PendingStatus slot={slot} />
        </div>
      ))}
      <span className="kf-canvas-meta">
        尚未就绪 {slots.length} 段，共 {formatSec(seconds)}
      </span>
    </div>
  )
}
