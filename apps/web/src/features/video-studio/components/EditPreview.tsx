/**
 * @file 剪辑镜头预览
 * @description 按生成片段选择素材版本并接续播放。合并的分镜共享一个版本，整段和逐镜沿用同一选择逻辑。
 */
import { PlayCircleOutlined } from '@ant-design/icons'
import { videoSegmentLabel } from '@knowframe/shared'
import { Alert, Button, Flex, Select, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { clipAudioLabel } from '../video-clips'
import type { SourceSlot } from '../video-edit'
import { CutInspector } from './CutInspector'
import { EditSlotPlayer, type EditPlaybackProps } from './EditSlotPlayer'

interface Props extends EditPlaybackProps {
  slots: SourceSlot[]
  ids: string[]
  onSelect: (index: number, id: string) => void
}

export function EditPreview({
  slots,
  shots,
  ids,
  captions,
  captionPosition,
  audio,
  position,
  onSeek,
  onSelect,
  onPlayback,
  onRefresh,
}: Props): React.JSX.Element {
  const { index } = position
  const slot = slots[index]
  const selected = slot?.versions.find(v => v.id === ids[index])
  const complete = slots.every((s, i) => s.versions.some(v => v.id === ids[i]))
  return (
    <Flex vertical gap={12}>
      {slot && selected?.mediaUrl ? (
        <EditSlotPlayer
          key={`${selected.id}:${position.sequence}:${selected.mediaUrl}`}
          slot={slot}
          shots={shots}
          onSeek={onSeek}
          src={selected.mediaUrl}
          position={position}
          audio={audio && selected.audio}
          captions={captions}
          captionPosition={captionPosition}
          onPlayback={onPlayback}
          onRefresh={onRefresh}
          onEnd={() => {
            const next = slots[index + 1]
            if (next) onSeek(next.startSec, true)
          }}
        />
      ) : (
        <Alert type="warning" showIcon title="当前镜头没有可预览的版本，请更换或补齐素材。" />
      )}
      <Flex align="center" justify="space-between" gap={8} wrap>
        <Typography.Text strong>镜头版本</Typography.Text>
        <CutInspector slots={slots} ids={ids} seek={onSeek} />
        <Button
          size="small"
          icon={<PlayCircleOutlined />}
          disabled={!complete}
          onClick={() => onSeek(0, true)}
        >
          {slots.length > 1 ? '从头连播' : '从头播放'}
        </Button>
      </Flex>
      {slots.some(s => s.shotEndIndex !== undefined) && (
        <Typography.Text type="secondary">
          合并的镜头共用一个素材版本，字幕仍可逐条调整。
        </Typography.Text>
      )}
      <Flex vertical gap={8} className="video-version-list">
        {slots.map((s, i) => {
          const active = s.versions.find(v => v.id === ids[i])
          return (
            <div key={s.shotIndex} className="edit-slot">
              <Button
                type={i === index ? 'primary' : 'default'}
                aria-pressed={i === index}
                onClick={() => onSeek(s.startSec)}
              >
                {videoSegmentLabel(s)} · {s.startSec}–{s.endSec}s
              </Button>
              <Select
                aria-label={videoSegmentLabel(s) + ' 素材版本'}
                placeholder={s.versions.length ? '请重新选择版本' : '没有可用素材'}
                value={active?.id}
                disabled={!s.versions.length}
                status={active ? undefined : 'error'}
                onChange={id => onSelect(i, id)}
                options={s.versions.map(v => ({
                  value: v.id,
                  label: [
                    formatDateTime(v.createdAt),
                    v.resolution,
                    clipAudioLabel(v.audio),
                    v.durationSec + ' 秒',
                  ]
                    .filter(Boolean)
                    .join(' · '),
                }))}
              />
            </div>
          )
        })}
      </Flex>
    </Flex>
  )
}
