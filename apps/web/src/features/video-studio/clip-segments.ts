/**
 * @file 镜头生成分段展示
 * @description 按共享分段结果定位镜头、展示时间轴和首帧范围，给出拆分或合并建议。生成授权范围由服务端返回的计划决定。
 */
import {
  VIDEO_GROUP_MAX_SEC,
  VideoClipSplitMode,
  WHOLE_VIDEO_SHOT_INDEX,
  videoSegmentLabel,
  type VideoClipSegment,
} from '@knowframe/shared'

type Range = Pick<VideoClipSegment, 'shotIndex' | 'shotEndIndex'>

export function matchesRange(a: Range, b: Range): boolean {
  return a.shotIndex === b.shotIndex && a.shotEndIndex === b.shotEndIndex
}

export function coversShot(segment: VideoClipSegment, index: number): boolean {
  return (
    segment.shotIndex === WHOLE_VIDEO_SHOT_INDEX ||
    (index >= segment.shotIndex && index <= (segment.shotEndIndex ?? segment.shotIndex))
  )
}

export function segmentSeconds(segment: VideoClipSegment): number {
  return Math.round((segment.endSec - segment.startSec) * 10) / 10
}

export function segmentTime(segment: VideoClipSegment): string {
  return `${segment.startSec}–${segment.endSec} 秒`
}

export function firstFrameNotice(first: Range): string {
  return `${videoSegmentLabel(first)}仅使用首帧图，不传设定图和参考图。`
}

export function segmentAdvice(
  segments: VideoClipSegment[],
  mode: VideoClipSplitMode,
): string | undefined {
  const long = segments.find(item => segmentSeconds(item) > VIDEO_GROUP_MAX_SEC)
  if (long) {
    return mode === VideoClipSplitMode.SINGLE
      ? '整段较长，若场景变化多，可改用智能分组，便于局部重做。'
      : `${videoSegmentLabel(long)}超过 ${VIDEO_GROUP_MAX_SEC} 秒，不会自动拆开。可在画面变化处拆分。`
  }
  if (
    mode === VideoClipSplitMode.PER_SHOT &&
    segments.some(
      (item, i) => i > 0 && segmentSeconds(item) <= 5 && segmentSeconds(segments[i - 1]!) <= 5,
    )
  ) {
    return '连续短镜头分开生成，人物或动作可能跳变。建议使用智能分组。'
  }
  const short = segments.find(item => segmentSeconds(item) < 2)
  if (short)
    return `${videoSegmentLabel(short)}不足 2 秒。素材至少生成 2 秒，合成时按分镜时间裁剪。`
  if (mode === VideoClipSplitMode.SMART && segments.length > 1) {
    const brief = segments.find(item => segmentSeconds(item) <= 5)
    if (brief)
      return `${videoSegmentLabel(brief)}单独成段仅 ${segmentSeconds(brief)} 秒。如需连续动作，请检查手动分界和场景参考图。`
  }
  return undefined
}
