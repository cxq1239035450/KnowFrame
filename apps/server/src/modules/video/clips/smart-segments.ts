/**
 * @file 智能生成片段的衔接与版本判断
 * @description 审核和模型使用相同的段内时间与跨段状态提示。生成参数沿用当前素材时，按共享分组算法核对镜头边界是否仍能匹配。
 */
import {
  VideoClipSplitMode,
  readDirection,
  PRODUCT_DIRECTION_PREFIX,
  videoClipSegments,
  type VideoClipSegment,
  type VideoShot,
} from '@knowframe/shared'

/** 摘录只取上一个分镜的结尾，避免把上一段的时间线重复送入模型。 */
export function continuityPrompt(
  shots: readonly VideoShot[],
  segment: VideoClipSegment,
  videoPrompt?: string | null,
): string {
  const product = readDirection(videoPrompt ?? '')['产品与人物']?.startsWith(
    PRODUCT_DIRECTION_PREFIX,
  )
  const start = shots[segment.shotIndex]
  const previous = shots[segment.shotIndex - 1]?.visual.trim().replace(/\s+/g, ' ')
  const state = previous ? Array.from(previous).slice(-140).join('') : ''
  return [
    product
      ? '按本段时间线连续拍摄。保持同一产品结构和接口方向，延续场景光线，切换视角时不改变几何形状。'
      : '按本段时间线连续拍摄。保持同一人物的外貌和服饰、道具状态、场景布局与光线方向一致。沿动作方向自然衔接，时间点只提示变化，不要每次都从静止或初始姿态开始。',
    state &&
      (!product || !start?.startNewGroup || start.entryGuide) &&
      `上一段末镜的画面描述仅作起始状态参考，不要重演该段动作：「${state}」。`,
    '若分镜明确变化场景、时间或主体，按新分镜自然转场，不要强行延续上一场景。',
  ]
    .filter(Boolean)
    .join('\n')
}

export function segmentTimeRange(shot: VideoShot, segment: VideoClipSegment): string {
  const seconds = (value: number): number => Math.round((value - segment.startSec) * 1000) / 1000
  return `${seconds(shot.startSec)}–${seconds(shot.endSec)} 秒`
}

export function smartBoundaries(shots: readonly VideoShot[]): number[] {
  return videoClipSegments(shots, VideoClipSplitMode.SMART).map(segment => segment.shotIndex)
}

/** 手动拆段、场景参考图和长文案均可能改变分组，不能仅比较时间码。 */
export function sameClipTimeline(
  current: readonly VideoShot[],
  next: readonly VideoShot[],
  mode: VideoClipSplitMode,
): boolean {
  if (
    current.length !== next.length ||
    current.some(
      (shot, i) => shot.startSec !== next[i]?.startSec || shot.endSec !== next[i]?.endSec,
    )
  )
    return false
  if (mode !== VideoClipSplitMode.SMART) return true
  const before = smartBoundaries(current)
  const after = smartBoundaries(next)
  return before.length === after.length && before.every((start, i) => start === after[i])
}
