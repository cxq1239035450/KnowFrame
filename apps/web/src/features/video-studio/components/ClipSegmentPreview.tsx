/**
 * @file 镜头生成范围预览
 * @description 根据当前草稿展示分段比例、时间边界、手动分段和重做范围，不触发生成或修改分镜。
 */
import {
  type VideoClipSegment,
  type VideoShot,
  VideoClipSplitMode,
  videoSegmentLabel,
} from '@knowframe/shared'
import { Flex, Typography } from 'antd'
import { segmentAdvice, segmentSeconds, segmentTime } from '../clip-segments'

interface Props {
  shots: VideoShot[]
  segments: VideoClipSegment[]
  mode: VideoClipSplitMode
}

export function ClipSegmentPreview({ shots, segments, mode }: Props): React.JSX.Element {
  const advice = segmentAdvice(segments, mode)
  if (!segments.length) return <Typography.Text type="warning">请先检查分镜时间。</Typography.Text>
  const smart = mode === VideoClipSplitMode.SMART
  return (
    <section className="video-segment-preview" aria-label="生成范围预览">
      <Flex align="center" justify="space-between" gap={4} wrap>
        <Typography.Text strong>
          {shots.length} 个分镜 → {segments.length} 段素材
        </Typography.Text>
        <span>共 {segments.at(-1)?.endSec} 秒</span>
      </Flex>
      <div aria-hidden className="video-segment-bar">
        {segments.map(segment => (
          <span key={segment.shotIndex} style={{ flexGrow: segmentSeconds(segment) }} />
        ))}
      </div>
      <ol>
        {segments.map((segment, i) => (
          <li key={segment.shotIndex}>
            <span className="video-segment-number">{i + 1}</span>
            <span>
              {videoSegmentLabel(segment)}
              {smart && shots[segment.shotIndex]?.startNewGroup && ' · 手动'}
            </span>
            <span>{segmentTime(segment)}</span>
            <strong>{segmentSeconds(segment)} 秒</strong>
          </li>
        ))}
      </ol>
      {smart && <div>同段镜头一起重做，改动段尾也可能影响下一段。取消手动分界后恢复自动分组。</div>}
      {advice && <Typography.Text type="warning">{advice}</Typography.Text>}
    </section>
  )
}
