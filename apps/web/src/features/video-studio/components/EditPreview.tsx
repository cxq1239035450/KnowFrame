/**
 * @file 剪辑素材预览
 * @description 根据分镜起点换算成片时间，在原素材上叠加当前字幕草稿，按镜头预览。
 */
import { WHOLE_VIDEO_SHOT_INDEX } from '@knowframe/shared'
import { Alert, Button, Flex, Select, Typography } from 'antd'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { clipAudioLabel, clipShotLabel } from '../video-clips'
import type { Cue, SourceSlot } from '../video-edit'

function shotLabel(index: number): string {
  return index === WHOLE_VIDEO_SHOT_INDEX ? '整段' : `镜头 ${clipShotLabel(index)}`
}

interface Props {
  slots: SourceSlot[]
  ids: string[]
  captions: Cue[]
  audio: boolean
  position: { index: number; offset: number }
  onSeek: (seconds: number) => void
  onSelect: (index: number, id: string) => void
}

export function EditPreview({
  slots,
  ids,
  captions,
  audio,
  position,
  onSeek,
  onSelect,
}: Props): React.JSX.Element {
  const { index, offset } = position
  const slot = slots[index]
  const selected = slot?.versions.find(v => v.id === ids[index])
  const [time, setTime] = useState((slot?.startSec ?? 0) + offset)
  const [failed, setFailed] = useState(false)
  const cue = captions.find(row => time >= row.startSec && time < row.endSec)
  return (
    <Flex vertical gap={12}>
      {slot && selected?.mediaUrl && !failed ? (
        <>
          <div
            style={{
              position: 'relative',
              background: '#111',
              borderRadius: 8,
              overflow: 'hidden',
            }}
          >
            <video
              aria-label="镜头预览"
              src={selected.mediaUrl}
              controls
              muted={!audio}
              preload="metadata"
              style={{ width: '100%', maxHeight: 360, display: 'block' }}
              onLoadedMetadata={event => {
                event.currentTarget.currentTime = offset
              }}
              onError={() => setFailed(true)}
              onTimeUpdate={event => {
                const player = event.currentTarget
                const seconds = slot.startSec + player.currentTime
                setTime(seconds)
                if (seconds >= slot.endSec && !player.paused) player.pause()
              }}
            />
            {cue?.caption && (
              <span
                style={{
                  position: 'absolute',
                  bottom: '24%',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  maxWidth: '86%',
                  width: 'max-content',
                  textAlign: 'center',
                  background: 'rgba(0,0,0,.55)',
                  color: 'white',
                  padding: '2px 8px',
                  pointerEvents: 'none',
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                }}
              >
                {cue.caption}
              </span>
            )}
          </div>
          <Typography.Text type="secondary">
            {shotLabel(slot.shotIndex)} · 全片 {time.toFixed(1)} 秒 · 字幕位置以合成结果为准
          </Typography.Text>
        </>
      ) : (
        <Alert type="warning" showIcon title="无法预览，请更换镜头版本或返回生成视频补齐素材。" />
      )}
      <Flex vertical gap={8} className="video-version-list">
        {slots.map((s, i) => (
          <Flex key={s.shotIndex} gap={8} align="center" wrap>
            <Button type={i === index ? 'primary' : 'default'} onClick={() => onSeek(s.startSec)}>
              {shotLabel(s.shotIndex)} · {s.startSec}–{s.endSec}s
            </Button>
            <Select
              style={{ flex: '1 1 200px', minWidth: 0 }}
              aria-label={shotLabel(s.shotIndex) + '素材版本'}
              placeholder="请选择可用版本"
              value={s.versions.find(v => v.id === ids[i])?.id}
              onChange={id => onSelect(i, id)}
              options={s.versions.map(v => ({
                value: v.id,
                label: [formatDateTime(v.createdAt), v.resolution, clipAudioLabel(v.audio)]
                  .filter(Boolean)
                  .join(' · '),
              }))}
            />
          </Flex>
        ))}
      </Flex>
    </Flex>
  )
}
