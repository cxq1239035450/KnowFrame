/**
 * @file 画布时间轴状态计算
 * @description 由分段与镜头素材推导每段的生成状态（已就绪 / 生成中 / 待生成）和待生成的计费秒数，供顶部按钮与底部时间轴共用；纯函数，不发请求。
 */
import { VideoClipStatus, WHOLE_VIDEO_SHOT_INDEX, type VideoClip } from '@knowframe/shared'
import { segmentRequestSeconds, type CanvasSegment } from './canvas-segments'

export type SegmentClipState = 'ready' | 'running' | 'pending'

const RUNNING_STATUSES: readonly VideoClipStatus[] = [
  VideoClipStatus.PENDING,
  VideoClipStatus.SUBMITTING,
  VideoClipStatus.RUNNING,
  VideoClipStatus.GENERATED,
]

/** 按照当前分组匹配完整请求，避免拆分前的旧片段占用新段。 */
export function segmentClipState(
  segment: CanvasSegment,
  clips: readonly VideoClip[],
): SegmentClipState {
  const first = segment.shots[0]
  if (!first) return 'pending'
  const whole = segment.key === 'seg-' + WHOLE_VIDEO_SHOT_INDEX
  const matching = clips.filter(
    clip =>
      clip.shotIndex === (whole ? WHOLE_VIDEO_SHOT_INDEX : first.index) &&
      clip.shotEndIndex ===
        (whole || segment.shots.length === 1 ? undefined : segment.shots.at(-1)?.index),
  )
  if (matching.some(clip => clip.status === VideoClipStatus.SUCCEEDED && clip.mediaUrl))
    return 'ready'
  return matching.some(clip => RUNNING_STATUSES.includes(clip.status)) ? 'running' : 'pending'
}

export function pendingSegments(
  segments: readonly CanvasSegment[],
  clips: readonly VideoClip[],
): CanvasSegment[] {
  return segments.filter(segment => segmentClipState(segment, clips) === 'pending')
}

export function pendingSeconds(
  segments: readonly CanvasSegment[],
  clips: readonly VideoClip[],
): number {
  return pendingSegments(segments, clips).reduce(
    (sum, segment) => sum + segmentRequestSeconds(segment),
    0,
  )
}
