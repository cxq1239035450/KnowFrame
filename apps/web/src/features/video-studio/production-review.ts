/**
 * @file 生成前审核状态
 * @description 区分未保存编辑和审核失效，并按实际生成范围判断是否影响已有剪辑。定向优化可继续使用旧建议，但不能覆盖手工改稿或绕过生成前审核。
 */
import {
  sameShotResources,
  VideoClipSplitMode,
  videoClipSegments,
  type RenderVideoRequest,
  type VideoGeneration,
} from '@knowframe/shared'

type SavedDraft = Pick<
  VideoGeneration,
  | 'title'
  | 'script'
  | 'videoPrompt'
  | 'negativePrompt'
  | 'shots'
  | 'clipSplitMode'
  | 'clipGuideMode'
  | 'clipAudio'
>

export function matchesReviewedDraft(
  saved: SavedDraft & Pick<VideoGeneration, 'productionReviewCurrent'>,
  draft: RenderVideoRequest,
): boolean {
  return Boolean(saved.productionReviewCurrent) && matchesSavedDraft(saved, draft)
}

export function matchesSavedDraft(saved: SavedDraft, draft: RenderVideoRequest): boolean {
  return (
    draft.title === saved.title &&
    draft.script === saved.script &&
    draft.videoPrompt === saved.videoPrompt &&
    draft.negativePrompt === (saved.negativePrompt ?? '') &&
    draft.clipSplitMode === saved.clipSplitMode &&
    draft.clipGuideMode === saved.clipGuideMode &&
    draft.clipAudio === saved.clipAudio &&
    draft.shots?.length === saved.shots.length &&
    draft.shots.every((shot, index) => {
      const original = saved.shots[index]
      return (
        original?.startSec === shot.startSec &&
        original.endSec === shot.endSec &&
        original.caption === shot.caption &&
        original.visual === shot.visual &&
        original.entryGuide === shot.entryGuide &&
        Boolean(original.startNewGroup) === Boolean(shot.startNewGroup) &&
        Boolean(original.omitProductSheet) === Boolean(shot.omitProductSheet) &&
        sameShotResources(original.resources, shot.resources)
      )
    })
  )
}

/** 改文字或资源也可能让智能分段重新排列，只有实际时间轴改变时才提示重置剪辑。 */
export function changesEditTimeline(
  saved: Pick<SavedDraft, 'clipSplitMode' | 'shots'>,
  draft: RenderVideoRequest,
): boolean {
  const shots = draft.shots ?? saved.shots
  const mode = draft.clipSplitMode ?? saved.clipSplitMode
  if (
    mode !== saved.clipSplitMode ||
    shots.length !== saved.shots.length ||
    shots.some(
      (shot, i) =>
        shot.startSec !== saved.shots[i]?.startSec || shot.endSec !== saved.shots[i]?.endSec,
    )
  )
    return true
  if (mode !== VideoClipSplitMode.SMART) return false
  const before = videoClipSegments(saved.shots, mode)
  const after = videoClipSegments(shots, mode)
  return (
    before.length !== after.length ||
    before.some(
      (segment, i) =>
        segment.shotIndex !== after[i]?.shotIndex ||
        segment.shotEndIndex !== after[i]?.shotEndIndex,
    )
  )
}
