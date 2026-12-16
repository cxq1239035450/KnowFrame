/**
 * @file 生成前审核状态
 * @description 区分未保存编辑和审核失效（是否失效以服务端 productionReviewCurrent 为准，页面只补充未保存修改与模型变化），整理审核过期的具体原因，并按实际生成范围判断是否影响已有剪辑。定向优化可继续使用旧建议，但不能覆盖手工改稿或绕过生成前审核。
 */
import {
  BotReviewStatus,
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
  | 'clipModel'
>

/** 启动素材拓展或继续优化时的提醒：生成的图片会改变参考图，服务端随即判定审核失效 */
export const REVIEW_EXPIRY_WARNING = '会使已完成的审核失效，需要重新审核后才能生成视频。'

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
    // 换模型会让审核失效（画质不会）；旧任务未记录模型时以默认模型审核，不算变化
    (!saved.clipModel || draft.clipModel === undefined || draft.clipModel === saved.clipModel) &&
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

/**
 * 已完成的审核为什么不再对应当前内容：服务端给出已保存内容的原因，页面补充未保存的修改。
 * 从未审核、审核进行中或失败时不算过期。
 */
export function reviewStaleReasons(
  g: Pick<
    VideoGeneration,
    'scriptReview' | 'productionReviewCurrent' | 'productionReviewStaleReasons'
  >,
  unsaved = false,
): string[] {
  const review = g.scriptReview
  if (review.running || review.status !== BotReviewStatus.COMPLETED || !review.scorecard) return []
  const reasons = g.productionReviewCurrent ? [] : [...(g.productionReviewStaleReasons ?? [])]
  if (!g.productionReviewCurrent && !reasons.length)
    reasons.push('素材、分镜或生成设置在审核后有修改')
  if (unsaved) reasons.push('页面上有未送审的修改')
  return reasons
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
