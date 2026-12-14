/**
 * @file 分镜表生成段标记
 * @description 在段首展示范围，允许在智能分组中单独指定分界。首帧优先时提示第一段覆盖的所有分镜。
 */
import { VideoContinuation, type VideoClipSegment, videoSegmentLabel } from '@knowframe/shared'
import { Checkbox, Flex, Tag } from 'antd'
import { coversShot, segmentTime } from '../clip-segments'

interface Props {
  segments: VideoClipSegment[]
  index: number
  manual: boolean
  smart: boolean
  disabled: boolean
  entryGuide?: string
  firstFrameOnly: boolean
  onChange: (checked: boolean) => void
}

export function ShotSegmentRow({
  segments,
  index,
  manual,
  smart,
  disabled,
  firstFrameOnly,
  entryGuide,
  onChange,
}: Props): React.JSX.Element | null {
  const position = segments.findIndex(item => coversShot(item, index))
  const segment = segments[position]
  const opening = firstFrameOnly && position === 0
  if (!smart && !opening && !entryGuide) return null
  const start = smart && segment?.shotIndex === index
  return (
    <Flex
      className={start ? 'video-shot-group-start' : 'video-shot-group'}
      gap={8}
      align="center"
      wrap
    >
      {smart && segment && (
        <span>
          第 {position + 1} 段
          {start && ` · ${videoSegmentLabel(segment)} · ${segmentTime(segment)}`}
        </span>
      )}
      {opening && <Tag color="gold">仅用首帧图</Tag>}
      {entryGuide && (
        <Tag color="blue">
          {entryGuide === VideoContinuation.TAIL
            ? '仅用上段末帧'
            : entryGuide === VideoContinuation.CONTEXT
              ? '参考上段末帧'
              : '仅用指定关键帧'}
        </Tag>
      )}
      {smart && index > 0 && (
        <Checkbox
          checked={manual || !!entryGuide}
          disabled={disabled || !!entryGuide}
          aria-label={`从镜头 ${index + 1} 另起一段`}
          onChange={e => onChange(e.target.checked)}
        >
          {entryGuide ? '衔接处固定分段' : '从此镜头另起一段'}
        </Checkbox>
      )}
    </Flex>
  )
}
