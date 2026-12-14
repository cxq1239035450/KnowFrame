/**
 * @file 视频生成片段规划
 * @description 设置预览、审核、生成和剪辑共用确定的分段边界。只合并相邻完整分镜，保留原时间轴和字幕。以首镜下标标识片段，合并时另存末镜下标。
 */
import {
  VIDEO_DURATION_MAX_SEC,
  VIDEO_CHAPTER_TARGET_SEC,
  VIDEO_SEGMENT_MAX_SEC,
  VIDEO_SEGMENT_REFERENCES,
  VIDEO_MAX_SHOT_VISUAL,
} from './constants/video-studio.constants'
import { VideoClipSplitMode, WHOLE_VIDEO_SHOT_INDEX } from './enums/video-clip.enum'
import { VideoResourceKind } from './enums/video-reference.enum'
import type { VideoShot } from './schemas/video-studio.schema'
import { findVideoResourceMentions } from './video-resource-mentions'

type Shot = Pick<VideoShot, 'startSec' | 'endSec'> & Partial<VideoShot>
export interface VideoClipSegment {
  shotIndex: number
  shotEndIndex?: number
  startSec: number
  endSec: number
}

/** 章节按整秒均分，余数分散到各章，避免最后只剩一秒。 */
export function videoChapterRanges(
  durationSec: number,
): Array<{ startSec: number; endSec: number }> {
  if (!Number.isInteger(durationSec) || durationSec <= 0 || durationSec > VIDEO_DURATION_MAX_SEC)
    return []
  const count =
    durationSec <= VIDEO_SEGMENT_MAX_SEC ? 1 : Math.round(durationSec / VIDEO_CHAPTER_TARGET_SEC)
  return Array.from({ length: count }, (_, i) => ({
    startSec: Math.round((i * durationSec) / count),
    endSec: Math.round(((i + 1) * durationSec) / count),
  }))
}

export const VIDEO_GROUP_TARGET_SEC = 10
export const VIDEO_GROUP_MAX_SEC = 15
// 总提示词仍受引擎限制，合并时为全局描述、配图说明和衔接要求预留空间。
const GROUP_TEXT_LIMIT = VIDEO_MAX_SHOT_VISUAL

export function videoSegmentLabel(
  segment: Pick<VideoClipSegment, 'shotIndex' | 'shotEndIndex'>,
): string {
  if (segment.shotIndex === WHOLE_VIDEO_SHOT_INDEX) return '整段'
  return (
    '镜头 ' +
    (segment.shotIndex + 1) +
    (segment.shotEndIndex === undefined ? '' : '–' + (segment.shotEndIndex + 1))
  )
}

function activeResources(shot: Shot): { scenes: Set<string>; subjects: Set<string> } {
  const scenes = new Set<string>()
  const subjects = new Set<string>()
  for (const { resource } of findVideoResourceMentions(shot.visual ?? '', shot.resources ?? [])) {
    const ids = resource.kind === VideoResourceKind.SCENE ? scenes : subjects
    ids.add(resource.imageId)
  }
  return { scenes, subjects }
}

function intersects(left: Set<string>, right: Set<string>): boolean {
  return [...left].some(id => right.has(id))
}

function segmentCost(seconds: number): number {
  // 每多起一段都需要重新建立画面。优先约十秒的组合，同时减少不足六秒的尾段。
  return 45 + (seconds - VIDEO_GROUP_TARGET_SEC) ** 2 + 3 * Math.max(0, 6 - seconds) ** 2
}

interface Plan {
  cost: number
  previous: number
  segment?: VideoClipSegment
}

/** 比较所有可行的连续切分，避免贪心取满后留下孤立的一两秒。 */
function smartSegments(shots: readonly Shot[]): VideoClipSegment[] {
  const resources = shots.map(activeResources)
  const plans: Plan[] = [{ cost: 0, previous: -1 }]
  for (const [start, first] of shots.entries()) {
    const prefix = plans[start]
    if (!prefix) continue
    // 时长接近的切法中，尽量不切开连续使用同一人物或道具的镜头。
    const previous = resources[start - 1]
    const currentSubjects = resources[start]?.subjects
    const cutCost =
      previous && currentSubjects && intersects(previous.subjects, currentSubjects) ? 8 : 0
    let scene: Set<string> | undefined
    const images = new Set<string>()
    let characters = 0
    for (let end = start; end < shots.length; end++) {
      const last = shots[end]
      if (!last) break
      const seconds = Math.round((last.endSec - first.startSec) * 1000) / 1000
      const nextScene = resources[end]?.scenes
      for (const id of nextScene ?? []) images.add(id)
      for (const id of resources[end]?.subjects ?? []) images.add(id)
      characters += (last.visual?.trim() || last.caption?.trim() || '').length
      if (
        end > start &&
        (last.entryGuide ||
          last.startNewGroup ||
          Boolean(last.omitProductSheet) !== Boolean(first.omitProductSheet) ||
          seconds > VIDEO_GROUP_MAX_SEC ||
          images.size > VIDEO_SEGMENT_REFERENCES ||
          characters > GROUP_TEXT_LIMIT)
      )
        break
      if (nextScene?.size) {
        if (scene && !intersects(nextScene, scene)) break
        scene = nextScene
      }
      const cost = prefix.cost + cutCost + segmentCost(seconds)
      const current = plans[end + 1]
      if (current && current.cost <= cost) continue
      plans[end + 1] = {
        cost,
        previous: start,
        segment: {
          shotIndex: start,
          ...(end > start && { shotEndIndex: end }),
          startSec: first.startSec,
          endSec: last.endSec,
        },
      }
    }
  }
  const result: VideoClipSegment[] = []
  for (let index = shots.length; index > 0;) {
    const plan = plans[index]
    if (!plan?.segment) return []
    result.push(plan.segment)
    index = plan.previous
  }
  return result.reverse()
}

export function videoClipSegments(
  shots: readonly Shot[],
  mode: VideoClipSplitMode,
): VideoClipSegment[] {
  const first = shots[0],
    last = shots.at(-1)
  if (!first || !last) return []
  if (mode === VideoClipSplitMode.SINGLE)
    return [{ shotIndex: WHOLE_VIDEO_SHOT_INDEX, startSec: first.startSec, endSec: last.endSec }]
  if (mode === VideoClipSplitMode.SMART) return smartSegments(shots)
  return shots.map(({ startSec, endSec }, shotIndex) => ({ shotIndex, startSec, endSec }))
}
