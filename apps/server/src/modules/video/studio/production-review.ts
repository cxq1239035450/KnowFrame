/**
 * @file 生成前审核版本校验
 * @description 将送审的脚本、分镜和图片绑定到审核结果。定向修改可以继续选用上次建议，生成新镜头要重新审核。
 */
import {
  BotReviewStatus,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoRevisionRequest,
  type Scorecard,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { sha256 } from '@utils/hash.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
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

export function productionHash(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): string {
  // PostgreSQL jsonb 可能重排对象键，按固定字段顺序编码镜头。
  const content = [
    generation.title,
    generation.script,
    generation.shots.map(s => [s.startSec, s.endSec, s.visual, s.caption]),
    generation.videoPrompt,
    generation.negativePrompt ?? '',
    generation.durationSec,
    generation.aspectRatio,
    generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
    generation.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
    generation.clipAudio ?? false,
    generation.captionsEnabled ?? true,
    generation.imageKey,
    generation.productViewsConfirmedIds?.sheet,
    assets.firstFrame?.sha256,
    assets.references.map(ref => ref.sha256),
  ]
  return sha256(Buffer.from(JSON.stringify(content)))
}

export function isProductionReviewed(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): boolean {
  return (
    isProductViewsConfirmed(generation.productViewIds, generation.productViewsConfirmedIds) &&
    generation.scriptReviewStatus === BotReviewStatus.COMPLETED &&
    !generation.scriptReviewScorecard?.revisedTarget &&
    generation.scriptReviewScorecard?.productionHash === productionHash(generation, assets)
  )
}

export function requireProductionReview(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): void {
  if (!isProductionReviewed(generation, assets))
    throw BusinessException.invalidState('请先在生成视频页完成当前素材、剧本和运镜的 Bot 审核')
}
