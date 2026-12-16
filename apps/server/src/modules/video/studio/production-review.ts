/**
 * @file 生成前审核版本校验
 * @description 审核版本包含脚本、分组边界、手动拆段、分镜资源对应的参考图、生成方式、引导方式、原生声音与模型；画质与成片是否烧录字幕只影响生成规格或后期合成，不让生成前审核失效。审核完成时另存一份内容摘要，审核失效后逐项比对给出具体原因（旧审核没有摘要时给出笼统原因）。提交生成时未审核、审核已过期或未通过都以 PRODUCTION_REVIEW_NOT_PASSED 拒绝，用户确认跳过审核后只核对分镜资源。
 */
import { HttpStatus } from '@nestjs/common'
import {
  BotReviewStatus,
  ErrorCode,
  ScorecardVerdict,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoRevisionRequest,
  type Scorecard,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { sha256 } from '@utils/hash.util'
import { assertShotResources } from '../clips/shot-resources'
import { smartBoundaries } from '../clips/smart-segments'
import type {
  ProductionReviewBasis,
  VideoGenerationEntity,
} from '../entities/video-generation.entity'
import type { RenderReferenceImages } from '../references/reference-image.service'
import { isProductViewsConfirmed } from '../views/product-view.jobs'

export function requireRevisionReview(
  generation: VideoGenerationEntity,
  input: VideoRevisionRequest,
): Scorecard {
  const review = generation.scriptReviewScorecard
  if (!generation.script || !generation.videoPrompt || !generation.shots.length)
    throw BusinessException.invalidState('请先生成脚本和分镜')
  if (
    generation.scriptReviewStatus !== BotReviewStatus.COMPLETED ||
    review?.reviewedAt !== input.reviewedAt
  )
    throw BusinessException.invalidState('审核意见已更新或尚未完成，请刷新后再选择')
  if (input.shotNumbers.some(number => number > generation.shots.length))
    throw BusinessException.invalidState('所选分镜不在当前脚本中，请重新选择')
  return review
}

function sheetOf(generation: VideoGenerationEntity): string | null {
  return generation.productViewsConfirmedIds?.skipped
    ? 'skipped'
    : (generation.productViewsConfirmedIds?.sheet ?? null)
}

function hashWithCaptionSlot(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
  captionSlot: boolean,
): string {
  // PostgreSQL jsonb 可能重排对象键，按固定字段顺序编码镜头。
  const content = [
    generation.title,
    generation.script,
    generation.shots.map(s => [
      s.startSec,
      s.endSec,
      s.visual,
      s.caption,
      ...(s.startNewGroup ? [true] : []),
      ...(s.entryGuide ? [s.entryGuide] : []),
      ...(s.omitProductSheet ? ['no-sheet'] : []),
      ...(s.resources?.length
        ? [
            s.resources.map(item => [
              item.kind,
              item.name,
              item.imageId,
              assets.referenceIds?.indexOf(item.imageId) ?? -1,
            ]),
          ]
        : []),
    ]),
    generation.videoPrompt,
    generation.negativePrompt ?? '',
    generation.durationSec,
    generation.aspectRatio,
    generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
    generation.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
    generation.clipAudio ?? false,
    captionSlot,
    generation.imageKey,
    sheetOf(generation) ?? undefined,
    assets.firstFrame?.sha256,
    assets.references.map(ref => ref.sha256),
    ...(generation.clipSplitMode === VideoClipSplitMode.SMART
      ? [smartBoundaries(generation.shots)]
      : []),
    // 模型影响镜头画面，必须重新审核；画质只影响分辨率，不放进审核版本。未选模型时不追加，旧审核版本保持有效。
    ...(generation.clipModel ? [generation.clipModel] : []),
  ]
  return sha256(Buffer.from(JSON.stringify(content)))
}

export function productionHash(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): string {
  return hashWithCaptionSlot(generation, assets, true)
}

/** 与审核版本相同的内容拆成可逐项比对的摘要；资源只按图片 id 记录，参考图顺序变化单独体现在 references */
export function productionBasisOf(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): ProductionReviewBasis {
  const content = [
    generation.title,
    generation.script,
    generation.shots.map(s => [
      s.startSec,
      s.endSec,
      s.visual,
      s.caption,
      s.startNewGroup ?? false,
      s.entryGuide ?? null,
      s.omitProductSheet ?? false,
      (s.resources ?? []).map(item => [item.kind, item.name, item.imageId]),
    ]),
    generation.videoPrompt,
    generation.negativePrompt ?? '',
    generation.durationSec,
    generation.aspectRatio,
  ]
  return {
    content: sha256(Buffer.from(JSON.stringify(content))),
    splitMode: generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
    guideMode: generation.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
    clipAudio: generation.clipAudio ?? false,
    clipModel: generation.clipModel ?? null,
    firstFrame: assets.firstFrame?.sha256 ?? null,
    references: assets.references.map(ref => ref.sha256),
    sheet: sheetOf(generation),
    imageKey: generation.imageKey,
  }
}

export function isProductionReviewed(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): boolean {
  const savedHash = generation.scriptReviewScorecard?.productionHash
  return (
    isProductViewsConfirmed(generation.productViewIds, generation.productViewsConfirmedIds) &&
    generation.scriptReviewStatus === BotReviewStatus.COMPLETED &&
    !generation.scriptReviewScorecard?.revisedTarget &&
    Boolean(
      savedHash &&
      (savedHash === productionHash(generation, assets) ||
        savedHash === hashWithCaptionSlot(generation, assets, false)),
    )
  )
}

const STALE_FALLBACK = '审核内容已变化'

/**
 * 审核已完成但不再对应当前内容时的具体原因；审核仍有效、从未完成审核时返回空数组。
 * 旧审核没有内容摘要，只能给出笼统原因。
 */
export function productionReviewStaleReasons(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): string[] {
  const scorecard = generation.scriptReviewScorecard
  if (generation.scriptReviewStatus !== BotReviewStatus.COMPLETED || !scorecard?.productionHash)
    return []
  if (isProductionReviewed(generation, assets)) return []
  const reasons: string[] = []
  if (scorecard.revisedTarget) reasons.push('已按审核意见定向优化')
  if (!isProductViewsConfirmed(generation.productViewIds, generation.productViewsConfirmedIds))
    reasons.push('三视图尚未确认')
  const saved = scorecard.productionBasis
  if (saved) {
    const now = productionBasisOf(generation, assets)
    if (saved.content !== now.content) reasons.push('脚本或分镜已修改')
    if (saved.firstFrame !== now.firstFrame) reasons.push('首帧图已更换')
    if (saved.references.join(',') !== now.references.join(',')) reasons.push('参考图已变化')
    if (saved.clipModel !== now.clipModel) reasons.push('模型已更改')
    if (saved.splitMode !== now.splitMode) reasons.push('生成方式已更改')
    if (saved.guideMode !== now.guideMode) reasons.push('引导方式已更改')
    if (saved.clipAudio !== now.clipAudio) reasons.push('原生声音设置已更改')
    if (saved.sheet !== now.sheet) reasons.push('三视图已更改')
    if (saved.imageKey !== now.imageKey) reasons.push('产品原图已更换')
  }
  return reasons.length ? [...new Set(reasons)] : [STALE_FALLBACK]
}

const reviewNotPassed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.PRODUCTION_REVIEW_NOT_PASSED, message, HttpStatus.CONFLICT)

/**
 * 付费生成前的审核关口；skipReview 为用户明确确认跳过，分镜资源仍必须有效。
 * 审核结论只在用户提交时核对（requirePass），worker 复核只确认审核仍对应当前内容。
 */
export function requireProductionReview(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
  options: { skipReview: boolean; requirePass?: boolean },
): void {
  assertShotResources(generation.shots, assets.referenceIds)
  if (options.skipReview) return
  const scorecard = generation.scriptReviewScorecard
  if (generation.scriptReviewStatus !== BotReviewStatus.COMPLETED || !scorecard?.productionHash)
    throw reviewNotPassed('尚未完成生成前审核，确认跳过审核后再提交')
  if (!isProductionReviewed(generation, assets))
    throw reviewNotPassed('生成前审核已过期，内容已变化，确认跳过审核后再提交')
  if (options.requirePass && scorecard.verdict !== ScorecardVerdict.PASS)
    throw reviewNotPassed('生成前审核未通过，确认仍要生成后再提交')
}
