/**
 * @file 生成前审核状态
 * @description 区分未保存编辑和审核失效。定向优化可继续使用旧建议，但不能覆盖手工改稿或绕过生成前审核。
 */
import type { RenderVideoRequest, VideoGeneration } from '@knowframe/shared'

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
        original.visual === shot.visual
      )
    })
  )
}
