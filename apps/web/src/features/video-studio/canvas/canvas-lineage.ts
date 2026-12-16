/**
 * @file 画布素材血缘、故事板文案摘要与镜头批注计算
 * @description 为无限画布提供纯函数支持：参考图编号与溯源查找、悬停某张参考图时命中的分镜与分段高亮集合、故事板卡片「字幕优先 + 画面单行摘要」排版、按镜头定位审核建议与失败素材的气泡统计，以及列间锚点三次贝塞尔连线路径。
 */
import {
  VideoContinuation,
  VideoMaterialNeedStatus,
  VideoReferenceOrigin,
  type VideoMaterialNeed,
  type VideoReferenceImage,
  type VideoShot,
} from '@knowframe/shared'
import { isInFlightNeed } from '../material-needs'
import { referenceImageLabel } from '../reference-images'
import type { ScriptSuggestion } from '../script-review'
import type { CanvasSegment } from './canvas-segments'

export interface CanvasAssetRef {
  id: string
  code: string
  label: string
  imageUrl: string
  isAiGenerated: boolean
}

export interface ShotCopySummary {
  headline: string
  subline?: string
  hasCaption: boolean
}

export interface ShotPinSummary {
  suggestions: ScriptSuggestion[]
  failedNeeds: VideoMaterialNeed[]
  runningNeeds: VideoMaterialNeed[]
}

export interface Point2D {
  x: number
  y: number
}

const LEADING_FRAME_PREFIX = /^(?:starting\s+frame|opening\s+frame|first\s+frame)\s*:\s*/i

export function buildAssetLookup(
  references: readonly VideoReferenceImage[],
): Map<string, CanvasAssetRef> {
  const map = new Map<string, CanvasAssetRef>()
  references.forEach((image, index) => {
    map.set(image.id, {
      id: image.id,
      code: `R${index + 1}`,
      label: referenceImageLabel(image, index),
      imageUrl: image.imageUrl,
      isAiGenerated: image.origin === VideoReferenceOrigin.AI_GENERATED,
    })
  })
  return map
}

export function isAssetUsedByShot(shot: VideoShot, imageId: string): boolean {
  if (shot.entryGuide === imageId) return true
  return Boolean(shot.resources?.some(resource => resource.imageId === imageId))
}

export function shotsUsingAsset(
  shots: readonly VideoShot[],
  imageId: string | undefined,
): Set<number> {
  const matched = new Set<number>()
  if (!imageId) return matched
  shots.forEach((shot, index) => {
    if (isAssetUsedByShot(shot, imageId)) matched.add(index)
  })
  return matched
}

export function segmentsUsingAsset(
  segments: readonly CanvasSegment[],
  imageId: string | undefined,
): Set<string> {
  const matched = new Set<string>()
  if (!imageId) return matched
  for (const segment of segments) {
    if (segment.shots.some(item => isAssetUsedByShot(item.shot, imageId))) {
      matched.add(segment.key)
    }
  }
  return matched
}

/** 收集单镜绑定的所有去重参考图（含指定关键帧与资源配图），用于故事板缩略条 */
export function shotBoundAssets(
  shot: VideoShot,
  lookup: ReadonlyMap<string, CanvasAssetRef>,
): CanvasAssetRef[] {
  const seen = new Set<string>()
  const result: CanvasAssetRef[] = []
  const push = (id: string | undefined): void => {
    if (!id || seen.has(id)) return
    const asset = lookup.get(id)
    if (!asset) return
    seen.add(id)
    result.push(asset)
  }
  if (
    shot.entryGuide &&
    shot.entryGuide !== VideoContinuation.TAIL &&
    shot.entryGuide !== VideoContinuation.CONTEXT
  ) {
    push(shot.entryGuide)
  }
  for (const resource of shot.resources ?? []) {
    push(resource.imageId)
  }
  return result
}

export function summarizeShotCopy(shot: Pick<VideoShot, 'caption' | 'visual'>): ShotCopySummary {
  const caption = shot.caption.trim()
  const rawVisual = shot.visual.trim()
  const cleanVisual = rawVisual.replace(LEADING_FRAME_PREFIX, '').trim()
  if (caption) {
    return {
      headline: caption,
      ...(cleanVisual ? { subline: cleanVisual } : {}),
      hasCaption: true,
    }
  }
  return {
    headline: cleanVisual || '暂无画面描述',
    hasCaption: false,
  }
}

export function buildShotPins(
  shotCount: number,
  pendingSuggestions: readonly ScriptSuggestion[],
  materialNeeds: readonly VideoMaterialNeed[],
): Map<number, ShotPinSummary> {
  const pins = new Map<number, ShotPinSummary>()
  const ensure = (index: number): ShotPinSummary | undefined => {
    if (index < 0 || index >= shotCount) return undefined
    const existing = pins.get(index)
    if (existing) return existing
    const created: ShotPinSummary = { suggestions: [], failedNeeds: [], runningNeeds: [] }
    pins.set(index, created)
    return created
  }
  for (const suggestion of pendingSuggestions) {
    for (const shotNumber of suggestion.shotNumbers) {
      ensure(shotNumber - 1)?.suggestions.push(suggestion)
    }
  }
  for (const need of materialNeeds) {
    const failed = need.status === VideoMaterialNeedStatus.FAILED
    const running = isInFlightNeed(need)
    if (!failed && !running) continue
    for (const shotIndex of need.shotIndexes) {
      const target = ensure(shotIndex)
      if (!target) continue
      if (failed) target.failedNeeds.push(need)
      else target.runningNeeds.push(need)
    }
  }
  return pins
}

/** 生成水平过渡平滑的三次贝塞尔连线路径 */
export function cubicWirePath(from: Point2D, to: Point2D): string {
  const dx = Math.max(24, Math.abs(to.x - from.x) * 0.5)
  const sign = to.x >= from.x ? 1 : -1
  const c1x = Math.round((from.x + dx * sign) * 10) / 10
  const c2x = Math.round((to.x - dx * sign) * 10) / 10
  const fx = Math.round(from.x * 10) / 10
  const fy = Math.round(from.y * 10) / 10
  const tx = Math.round(to.x * 10) / 10
  const ty = Math.round(to.y * 10) / 10
  return `M ${fx} ${fy} C ${c1x} ${fy}, ${c2x} ${ty}, ${tx} ${ty}`
}
