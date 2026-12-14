/**
 * @file 剪辑片段播放器
 * @description 按原分镜定位组内画面和字幕。每段使用一个视频源，播放到分组边界后通知父组件接续播放。
 */
import { ReloadOutlined } from '@ant-design/icons'
import { videoSegmentLabel, type VideoShot, type VideoEdit } from '@knowframe/shared'
import { Alert, Button, Flex, Typography } from 'antd'
import { useRef, useState } from 'react'
import type { Cue, SourceSlot } from '../video-edit'

export interface EditPlaybackProps {
  shots: VideoShot[]
  captionPosition?: VideoEdit['captionPosition']
  captions: Cue[]
  audio: boolean
  position: { index: number; offset: number; sequence: number; autoplay: boolean }
  onSeek: (seconds: number, autoplay?: boolean) => void
  onPlayback: (seconds: number) => void
  onRefresh?: () => void
}

interface PlayerProps extends EditPlaybackProps {
  slot: SourceSlot
  src: string
  onEnd: () => void
}

export function EditSlotPlayer({
  slot,
  shots,
  src,
  position,
  captions,
  captionPosition,
  audio,
  onSeek,
  onPlayback,
  onEnd,
  onRefresh,
}: PlayerProps): React.JSX.Element {
  const [ratio, setRatio] = useState(16 / 9)
  const [time, setTime] = useState(slot.startSec + position.offset)
  const [failed, setFailed] = useState(false)
  const advanced = useRef(false)
  const cue = captions.find(row => time >= row.startSec && time < row.endSec)
  const advance = (): void => {
    if (advanced.current) return
    advanced.current = true
    onEnd()
  }
  if (failed)
    return (
      <Alert
        type="warning"
        showIcon
        title="无法播放这个版本。刷新后仍不可用时，请更换素材。"
        action={
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => {
              onRefresh?.()
              setFailed(false)
            }}
          >
            重试预览
          </Button>
        }
      />
    )
  return (
    <>
      <div
        className="edit-player-frame"
        style={{
          aspectRatio: String(ratio),
          width: `min(100%, calc(var(--preview-height) * ${ratio}))`,
        }}
      >
        <video
          aria-label="镜头预览"
          src={src}
          controls
          muted={!audio}
          playsInline
          preload="metadata"
          autoPlay={position.autoplay}
          onLoadedMetadata={e => {
            if (e.currentTarget.videoHeight)
              setRatio(e.currentTarget.videoWidth / e.currentTarget.videoHeight)
            e.currentTarget.currentTime = Math.min(position.offset, e.currentTarget.duration)
          }}
          onError={() => setFailed(true)}
          onPlay={() => {
            advanced.current = false
          }}
          onEnded={advance}
          onTimeUpdate={event => {
            const player = event.currentTarget
            const seconds = Math.min(slot.startSec + player.currentTime, slot.endSec)
            setTime(seconds)
            onPlayback(seconds)
            if (seconds >= slot.endSec && !player.paused) {
              player.pause()
              advance()
            }
          }}
        />
        {cue?.caption.trim() && (
          <span className="edit-player-caption" data-position={captionPosition}>
            {cue.caption}
          </span>
        )}
      </div>
      <Flex align="center" gap={10} wrap justify="space-between">
        <Typography.Text strong className="edit-clock">
          {videoSegmentLabel(slot)} · 全片 {time.toFixed(1)} 秒
        </Typography.Text>
        <Typography.Text type="secondary">原片预览，时长与字幕以成片为准</Typography.Text>
      </Flex>
      {slot.shotEndIndex !== undefined && (
        <Flex gap={6} align="center" wrap>
          <Typography.Text type="secondary">分镜定位</Typography.Text>
          {shots
            .slice(slot.shotIndex, slot.shotEndIndex + 1)
            .map(({ startSec, endSec }, offset) => {
              const label = videoSegmentLabel({ shotIndex: slot.shotIndex + offset })
              const active = time >= startSec && time < endSec
              return (
                <Button
                  key={startSec}
                  size="small"
                  type={active ? 'primary' : 'default'}
                  aria-pressed={active}
                  aria-label={`定位${label}，全片 ${startSec} 秒`}
                  onClick={() => onSeek(startSec)}
                >
                  {label}
                </Button>
              )
            })}
        </Flex>
      )}
    </>
  )
}
