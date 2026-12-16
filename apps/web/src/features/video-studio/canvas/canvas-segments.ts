/**
 * @file 画布分段视图模型
 * @description 把分镜按共享的智能分组规则整理成画布与迷你时间轴共用的分段结构，并给出段首衔接与请求时长说明；纯函数，不发请求。
 */
import {
  VideoClipSplitMode,
  VideoContinuation,
  videoClipSegments,
  WHOLE_VIDEO_SHOT_INDEX,
  type VideoShot,
} from '@knowframe/shared'

export interface CanvasShot {
  index: number
  startSec: number
  endSec: number
  visual: string
  caption: string
  shot: VideoShot
}

export interface CanvasSegment {
  key: string
  label: string
  startSec: number
  endSec: number
  shots: CanvasShot[]
  entryGuide: VideoShot['entryGuide']
}

// 视频引擎单次至少生成 2 秒，短段按此计费，合成时再按分镜时间裁剪。
const MIN_REQUEST_SEC = 2

function toCanvasShot(shot: VideoShot, index: number): CanvasShot {
  return {
    index,
    startSec: shot.startSec,
    endSec: shot.endSec,
    visual: shot.visual,
    caption: shot.caption,
    shot,
  }
}

/** 与生成计划共用任务的拆分方式，智能分组时手工新起片段、段首引导和场景切换处都会断开。 */
export function buildCanvasSegments(
  shots: readonly VideoShot[],
  mode: VideoClipSplitMode = VideoClipSplitMode.SMART,
): CanvasSegment[] {
  return videoClipSegments(shots, mode).map((segment, i) => {
    const first = segment.shotIndex === WHOLE_VIDEO_SHOT_INDEX ? 0 : segment.shotIndex
    const end =
      segment.shotIndex === WHOLE_VIDEO_SHOT_INDEX
        ? shots.length - 1
        : (segment.shotEndIndex ?? segment.shotIndex)
    const members = shots
      .slice(first, end + 1)
      .map((shot, offset) => toCanvasShot(shot, first + offset))
    return {
      key: `seg-${segment.shotIndex}`,
      label: `P${i + 1}`,
      startSec: segment.startSec,
      endSec: segment.endSec,
      shots: members,
      entryGuide: shots[first]?.entryGuide,
    }
  })
}

export function formatClock(sec: number): string {
  const total = Math.max(0, Math.round(sec))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function isLinkedGuide(guide: VideoShot['entryGuide']): boolean {
  return guide === VideoContinuation.TAIL || guide === VideoContinuation.CONTEXT
}

/** 段与段之间的衔接说明，文案与片段衔接下拉保持一致。 */
export function entryGuideLabel(guide: VideoShot['entryGuide']): string {
  if (guide === VideoContinuation.TAIL) return '连续运镜 · 上段末帧起拍'
  if (guide === VideoContinuation.CONTEXT) return '切换机位 · 上段末帧参考'
  if (guide) return '指定关键帧 · 按参考图起拍'
  return '独立画面 · 重新起拍'
}

export function segmentRequestSeconds(segment: Pick<CanvasSegment, 'startSec' | 'endSec'>): number {
  return Math.max(MIN_REQUEST_SEC, Math.ceil(segment.endSec - segment.startSec))
}

/** 依赖上段时先说明依赖，再给出合并镜数与请求时长。 */
export function segmentSummary(segment: CanvasSegment, previous?: CanvasSegment): string {
  const parts: string[] = []
  if (previous && isLinkedGuide(segment.entryGuide)) parts.push(`依赖 ${previous.label} 尾帧`)
  parts.push(segment.shots.length > 1 ? `合并 ${segment.shots.length} 镜` : '单镜')
  parts.push(`请求 ${segmentRequestSeconds(segment)}s`)
  return parts.join(' · ')
}
