/**
 * @file 长片衔接建议
 * @description 根据当前分组、场景和主体引用选择末帧参考。保护已指定的首帧或关键帧，避免长依赖跨越章节。
 */
import {
  findVideoResourceMentions,
  VideoResourceKind,
  VideoContinuation,
  VIDEO_CHAPTER_TARGET_SEC,
  type VideoClipSegment,
} from '@knowframe/shared'
import type { ShotDraft } from './shots'

function bindings(shot: ShotDraft, scene: boolean): Set<string> {
  return new Set(
    findVideoResourceMentions(shot.visual, shot.resources ?? [])
      .filter(({ resource }) => (resource.kind === VideoResourceKind.SCENE) === scene)
      .map(({ resource }) => resource.imageId),
  )
}

function switched(a: ShotDraft, b: ShotDraft, scene: boolean): boolean {
  const left = bindings(a, scene),
    right = bindings(b, scene)
  return !!left.size && !!right.size && ![...left].some(id => right.has(id))
}

export function suggestGuides(shots: ShotDraft[], segments: VideoClipSegment[]): ShotDraft[] {
  const next = [...shots]
  let start = segments[0]?.startSec ?? 0
  for (const segment of segments.slice(1)) {
    const { shotIndex: index, startSec } = segment
    const shot = shots[index],
      previous = shots[index - 1]
    if (!shot || !previous) continue
    if (shot.entryGuide) {
      if (!isLinked(shot.entryGuide)) start = startSec
      continue
    }
    if (
      shot.startNewGroup ||
      startSec - start >= VIDEO_CHAPTER_TARGET_SEC ||
      switched(previous, shot, true) ||
      switched(previous, shot, false)
    ) {
      start = startSec
      continue
    }
    next[index] = { ...shot, entryGuide: VideoContinuation.CONTEXT }
  }
  return next
}

export function isLinked(guide?: string): boolean {
  return guide === VideoContinuation.TAIL || guide === VideoContinuation.CONTEXT
}
