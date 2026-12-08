/**
 * @file 视频工作室映射
 * @description 把生成任务、成片、评分实体显式映射为共享包中的对外结构，并拼出参考图片与成片的访问地址；运行状态（含脚本校验是否执行中）与评分统计由调用方查询后传入。
 */
import type { VideoGeneration, VideoRating, VideoRender } from '@knowframe/shared'
import { API_PREFIX } from '@configs/app.constants'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoRatingEntity } from '../entities/video-rating.entity'
import type { VideoRenderEntity } from '../entities/video-render.entity'
import { toBotReview } from '../review/video-review.jobs'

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
  return `/${API_PREFIX}/video-generations/${id}/image`
}

export function renderMediaUrl(id: string): string {
  return `/${API_PREFIX}/video-renders/${id}/media`
}

export function toVideoGenerationView(
  entity: VideoGenerationEntity,
  runtime: GenerationRuntime,
): VideoGeneration {
  return {
    id: entity.id,
    status: entity.status,
    failedStage: entity.failedStage,
    error: entity.error,
    inputText: entity.inputText,
    imageUrl: entity.imageKey ? generationImageUrl(entity.id) : null,
    durationSec: entity.durationSec,
    aspectRatio: entity.aspectRatio,
    placement: entity.placement,
    market: entity.market,
    outputLanguage: entity.outputLanguage,
    topicId: entity.topicId,
    title: entity.title,
    imageDescription: entity.imageDescription,
    script: entity.script,
    shots: entity.shots,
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
    scriptReview: toBotReview(
      {
        status: entity.scriptReviewStatus,
        scorecard: entity.scriptReviewScorecard,
        error: entity.scriptReviewError,
        updatedAt: entity.scriptReviewUpdatedAt,
      },
      runtime.scriptReviewRunning,
    ),
    renderId: entity.renderId,
    videoUrl: entity.renderId ? renderMediaUrl(entity.renderId) : null,
    attempt: entity.attempt,
    autoRevisionCount: entity.autoRevisionCount,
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
