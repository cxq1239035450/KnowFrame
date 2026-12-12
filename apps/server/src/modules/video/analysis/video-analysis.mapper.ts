/**
 * @file 视频分析映射
 * @description 把视频分析实体显式映射为共享包中的 VideoAnalysis，并拼出视频媒体的访问地址（按链接分析下载完成前没有视频文件，地址为空），早期的分析结果补齐运镜与补充维度；分析与校验是否执行中由调用方查询队列后传入。
 */
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import type { VideoAnalysis } from '@knowframe/shared'
import { API_PREFIX } from '@configs/app.constants'
import type { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { toBotReview } from '../review/video-review.jobs'
import { readStoredResult } from './analysis-normalize'

export interface AnalysisRuntime {
  running: boolean
  interrupted: boolean
  reviewRunning: boolean
}

export function analysisMediaUrl(id: string): string {
  return workspaceMediaUrl(`/${API_PREFIX}/video-analyses/${id}/media`)
}

export function toVideoAnalysisView(
  entity: VideoAnalysisEntity,
  runtime: AnalysisRuntime,
): VideoAnalysis {
  return {
    id: entity.id,
    title: entity.title,
    sourceUrl: entity.sourceUrl,
    note: entity.note,
    origin: entity.origin,
    socialVideoId: entity.socialVideoId,
    profileId: entity.profileId,
    aspects: entity.aspects,
    reference: entity.reference,
    mediaUrl: entity.storageKey ? analysisMediaUrl(entity.id) : null,
    mediaSimulated: entity.mediaSimulated,
    contentType: entity.contentType,
    bytes: entity.bytes,
    frameCount: entity.frameTimes?.length ?? null,
    durationSec: entity.durationSec,
    width: entity.width,
    height: entity.height,
    status: entity.status,
    error: entity.error,
    engine: entity.engine,
    result: readStoredResult(entity.result),
    review: toBotReview(
      {
        status: entity.reviewStatus,
        scorecard: entity.reviewScorecard,
        error: entity.reviewError,
        updatedAt: entity.reviewUpdatedAt,
      },
      runtime.reviewRunning,
    ),
    candidateId: entity.candidateId,
    attempt: entity.attempt,
    running: runtime.running,
    interrupted: runtime.interrupted,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}
