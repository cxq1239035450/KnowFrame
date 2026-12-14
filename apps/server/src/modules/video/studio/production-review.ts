/**
 * @file 生成前审核版本校验
 * @description 审核版本包含脚本、分组边界、手动拆段和分镜资源对应的参考图；成片是否烧录字幕仅影响后期合成，不再让生成前审核失效，同时兼容历史审核摘要。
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
import { assertShotResources } from '../clips/shot-resources'
import { smartBoundaries } from '../clips/smart-segments'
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
    generation.productViewsConfirmedIds?.skipped
      ? 'skipped'
      : generation.productViewsConfirmedIds?.sheet,
    assets.firstFrame?.sha256,
    assets.references.map(ref => ref.sha256),
    ...(generation.clipSplitMode === VideoClipSplitMode.SMART
      ? [smartBoundaries(generation.shots)]
      : []),
  ]
  return sha256(Buffer.from(JSON.stringify(content)))
}

export function productionHash(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): string {
  return hashWithCaptionSlot(generation, assets, true)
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

export function requireProductionReview(
  generation: VideoGenerationEntity,
  assets: RenderReferenceImages,
): void {
  assertShotResources(generation.shots, assets.referenceIds)
  if (!isProductionReviewed(generation, assets))
    throw BusinessException.invalidState('请先在生成视频页完成当前素材、剧本和运镜的 Bot 审核')
}
