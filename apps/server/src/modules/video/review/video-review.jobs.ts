/**
 * @file 视频 bot 校验队列任务
 * @description 定义 video-review 队列中脚本校验、视频分析校验与审核经验整理任务的数据结构、确定性 jobId 与重试策略，以及把实体上保存的校验字段映射为共享包中的 BotReview。校验交给外部 bot 执行，与本机的脚本、渲染、抽帧任务分开排队。
 */
import type { JobsOptions } from 'bullmq'
import { type BotReview, BotReviewStatus, type Scorecard } from '@knowframe/shared'
import type { WorkspaceJobData } from '@common/workspace/workspace-job'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'

export interface ScriptReviewJobData extends WorkspaceJobData {
  generationId: string
  /** 生成前审核为 true；停用脚本初审前排队的初审任务没有此字段，执行时直接跳过 */
  production?: boolean
  /** 提交时的校验次数；与生成任务当前值不一致的任务已过期，直接跳过 */
  reviewAttempt: number
}

export interface AnalysisReviewJobData extends WorkspaceJobData {
  analysisId: string
  reviewAttempt: number
}

export interface ReviewLessonJobData extends WorkspaceJobData {
  runId: string
}

export type VideoReviewJobData = ScriptReviewJobData | AnalysisReviewJobData | ReviewLessonJobData

export interface VideoReviewJobResult {
  id: string
  skipped: boolean
  candidateId?: string | null
}

/** 实体上保存的一次 bot 校验；status 为空表示还没有提交过校验 */
export interface StoredBotReview {
  status: BotReviewStatus | null
  scorecard: Scorecard | null
  error: string | null
  updatedAt: Date | null
}

/** bot 任务以 jobId 作为幂等键，重试会复用同一次校验；只重试一次，避免长时间占用 bot */
export const REVIEW_JOB_OPTIONS: JobsOptions = { ...DEFAULT_JOB_OPTIONS, attempts: 2 }

export function scriptReviewJobId(generationId: string, reviewAttempt: number): string {
  return `${generationId}-script-review-${reviewAttempt}`
}

/** 每次整理记录只投递一次；Agent 以同一 jobId 为幂等键，重试复用同一次归纳 */
export function reviewLessonJobId(runId: string): string {
  return `${runId}-review-lessons`
}

export function analysisReviewJobId(analysisId: string, reviewAttempt: number): string {
  return `${analysisId}-review-${reviewAttempt}`
}

/** 已提交但尚未结束的校验，需要查询队列任务才能判断是否仍在执行 */
export function isReviewInFlight(status: BotReviewStatus | null): boolean {
  return status === BotReviewStatus.PENDING || status === BotReviewStatus.RUNNING
}

export function toBotReview(stored: StoredBotReview, running: boolean): BotReview {
  return {
    status: stored.status ?? BotReviewStatus.PENDING,
    scorecard: stored.scorecard,
    error: stored.error,
    running,
    updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
  }
}
