/**
 * @file 视频工作室映射
 * @description 映射任务、成片与评分，区分定向优化记录和 Bot 原始建议，返回最近一次写脚本时采用的设置与对话创建时确认的创意要点（审核建议处理标记只在与当前评分表同一轮时返回），不向客户端暴露内部审核摘要值。
 */
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import {
  ScorecardSchema,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoGeneration,
  type VideoRating,
  type VideoRender,
} from '@knowframe/shared'
import { API_PREFIX } from '@configs/app.constants'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoRatingEntity } from '../entities/video-rating.entity'
import type { VideoRenderEntity } from '../entities/video-render.entity'
import { toBotReview } from '../review/video-review.jobs'
import { isProductViewsConfirmed } from '../views/product-view.jobs'

export interface GenerationRuntime {
  running: boolean
  interrupted: boolean
  /** 当前脚本校验的队列任务仍在排队或执行 */
  scriptReviewRunning: boolean
}

export interface RenderRatingStats {
  ratingCount: number
  lastRatedAt: Date | null
}

export const EMPTY_RATING_STATS: RenderRatingStats = { ratingCount: 0, lastRatedAt: null }

export function generationImageUrl(id: string): string {
  return workspaceMediaUrl(`/${API_PREFIX}/video-generations/${id}/image`)
}

export function renderMediaUrl(id: string): string {
  return workspaceMediaUrl(`/${API_PREFIX}/video-renders/${id}/media`)
}

export function toVideoGenerationView(
  entity: VideoGenerationEntity,
  runtime: GenerationRuntime,
): VideoGeneration {
  return {
    id: entity.id,
    clipAudio: entity.clipAudio ?? false,
    captionsEnabled: entity.captionsEnabled ?? true,
    clipResolution: entity.clipResolution ?? null,
    clipModel: entity.clipModel ?? null,
    clipSplitMode: entity.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
    clipGuideMode: entity.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
    status: entity.status,
    failedStage: entity.failedStage,
    error: entity.error,
    inputText: entity.inputText,
    creativeBrief: entity.creativeBrief ?? null,
    imageUrl: entity.imageKey ? generationImageUrl(entity.id) : null,
    durationSec: entity.durationSec,
    aspectRatio: entity.aspectRatio,
    placement: entity.placement,
    market: entity.market,
    outputLanguage: entity.outputLanguage,
    contentStyle: entity.contentStyle ?? null,
    visualStyle: entity.visualStyle ?? null,
    topicId: entity.topicId,
    enterpriseProfileId: entity.enterpriseProfileId ?? null,
    contentTemplate: entity.contentTemplate,
    trade: entity.tradeOptions ?? null,
    ...(entity.characters?.length && { characters: entity.characters }),
    title: entity.title,
    imageDescription: entity.imageDescription,
    script: entity.script,
    shots: entity.shots,
    edit: entity.edit ?? null,
    videoPrompt: entity.videoPrompt,
    negativePrompt: entity.negativePrompt,
    scriptEngine: entity.scriptEngine,
    renderEngine: entity.renderEngine,
    publishCopy: entity.publishCopy,
    hashtags: entity.hashtags,
    creativeBasis: entity.creativeBasis,
    citations: entity.citations,
    personaCitation: entity.personaCitation,
    trendCitation: entity.trendCitation,
    reviewLessons: entity.reviewLessons ?? [],
    revisedTarget: entity.scriptReviewScorecard?.revisedTarget,
    scriptSettings: entity.scriptSettings ?? null,
    scriptReview: toBotReview(
      {
        status: entity.scriptReviewStatus,
        scorecard:
          entity.scriptReviewScorecard?.productionHash ||
          entity.scriptReviewScorecard?.revisedTarget
            ? ScorecardSchema.parse(entity.scriptReviewScorecard)
            : entity.scriptReviewScorecard,
        error: entity.scriptReviewError,
        updatedAt: entity.scriptReviewUpdatedAt,
      },
      runtime.scriptReviewRunning,
    ),
    scriptReviewStartedAt: entity.scriptReviewStartedAt?.toISOString() ?? null,
    scriptReviewSuggestions:
      entity.scriptReviewSuggestions &&
      entity.scriptReviewSuggestions.reviewedAt === entity.scriptReviewScorecard?.reviewedAt
        ? entity.scriptReviewSuggestions
        : null,
    renderId: entity.renderId,
    videoUrl: entity.renderId ? renderMediaUrl(entity.renderId) : null,
    attempt: entity.attempt,
    draftRevision: entity.draftRevision,
    productViewsConfirmed: isProductViewsConfirmed(
      entity.productViewIds,
      entity.productViewsConfirmedIds,
    ),
    running: runtime.running,
    interrupted: runtime.interrupted,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

export function toVideoRenderView(
  entity: VideoRenderEntity,
  stats: RenderRatingStats,
): VideoRender {
  return {
    id: entity.id,
    source: entity.source,
    generationId: entity.generationId,
    title: entity.title,
    topic: entity.topic,
    contentType: entity.contentType,
    bytes: entity.bytes,
    width: entity.width,
    height: entity.height,
    renderEngine: entity.renderEngine,
    mediaUrl: renderMediaUrl(entity.id),
    ratingCount: stats.ratingCount,
    lastRatedAt: stats.lastRatedAt ? stats.lastRatedAt.toISOString() : null,
    createdAt: entity.createdAt.toISOString(),
  }
}

export function toVideoRatingView(entity: VideoRatingEntity): VideoRating {
  return {
    id: entity.id,
    renderId: entity.renderId,
    raterId: entity.raterId,
    scores: {
      hook: entity.scoreHook,
      script: entity.scoreScript,
      visual: entity.scoreVisual,
      audio: entity.scoreAudio,
      pacing: entity.scorePacing,
    },
    tags: entity.tags,
    comment: entity.comment,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}
