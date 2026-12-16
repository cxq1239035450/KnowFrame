/**
 * @file 分段素材版本选择与预览
 * @description 选用版本由工作台管理并用于合成，弹窗中可独立预览其他版本。切换版本不会提交生成请求或改变已有成片。
 */
import { CheckOutlined, PlayCircleOutlined } from '@ant-design/icons'
import { videoSegmentLabel } from '@knowframe/shared'
import { Button, Modal, Tag } from 'antd'
import { useState } from 'react'
import { formatSec } from '../shots'
import { clipAudioLabel, formatClipSpec } from '../video-clips'
import { type ClipSlot, slotTitle } from './review-clips'

interface VersionProps {
  slot: ClipSlot
  selectedClipId?: string
  onSelectClip?: (segmentIndex: number, clipId: string) => void
}

export function ClipVersionCard({
  slot,
  selectedClipId,
  onSelectClip,
}: VersionProps): React.JSX.Element | null {
  const [previewId, setPreviewId] = useState<string>()
  const clips = slot.versions
  const selected = clips.find(v => v.id === selectedClipId) ?? clips.at(-1)
  const preview = clips.find(v => v.id === previewId)
  if (!selected) return null

  return (
    <div
      className="kf-clip-card"
      data-wire-in={`col3-clip-${slot.order}`}
      data-wire-out={`col3-clip-${slot.order}`}
    >
      <div className="kf-canvas-card__head">
        <strong>{slotTitle(slot)}</strong>
        <Tag variant="filled" color="success">
          采用 v{clips.indexOf(selected) + 1}
        </Tag>
      </div>
      <div className="kf-canvas-meta">
        {videoSegmentLabel(slot.segment)} · {formatSec(slot.seconds)}
      </div>
      <div className="kf-clip-card__body">
        <div className="kf-clip-card__versions">
          {clips.map((clip, i) => (
            <button
              key={clip.id}
              type="button"
              className="kf-clip-card__thumb"
              aria-pressed={clip.id === selected.id}
              aria-label={`P${slot.order} 采用版本 v${i + 1}`}
              onClick={() =>
                onSelectClip ? onSelectClip(slot.order - 1, clip.id) : setPreviewId(clip.id)
              }
            >
              <video
                src={clip.mediaUrl ?? undefined}
                muted
                playsInline
                preload="metadata"
                aria-hidden="true"
              />
              <span>v{i + 1}</span>
              {clip.id === selected.id && <CheckOutlined />}
            </button>
          ))}
        </div>
        <Button
          type="link"
          size="small"
          icon={<PlayCircleOutlined />}
          onClick={() => setPreviewId(selected.id)}
        >
          预览版本
        </Button>
      </div>
      {preview && (
        <Modal
          title={`${slotTitle(slot)} · 预览 v${clips.indexOf(preview) + 1}`}
          open
          onCancel={() => setPreviewId(undefined)}
          okText={preview === selected ? '已采用' : '采用此版本'}
          cancelText="关闭"
          okButtonProps={{ disabled: preview === selected || !onSelectClip }}
          onOk={() => {
            onSelectClip?.(slot.order - 1, preview.id)
            setPreviewId(undefined)
          }}
        >
          <video
            key={preview.id}
            className="kf-clip-card__media"
            src={preview.mediaUrl ?? undefined}
            controls
            playsInline
            preload="metadata"
          />
          <p>
            {formatClipSpec(preview)} · {clipAudioLabel(preview.audio)} ·{' '}
            {formatSec(preview.durationSec)}
          </p>
          <div className="kf-clip-card__versions">
            {clips.map((version, i) => (
              <Button
                key={version.id}
                type={preview === version ? 'primary' : 'default'}
                onClick={() => setPreviewId(version.id)}
              >
                v{i + 1}
                {version === selected && '（已采用）'}
              </Button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}
