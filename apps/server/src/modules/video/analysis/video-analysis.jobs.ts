/**
 * @file 视频分析队列任务
 * @description 定义 video-analysis 队列中分析任务的数据结构、确定性 jobId 与被分析视频的存储 key；校验任务在 video-review 队列中，定义见 review/video-review.jobs。
 */
import type { WorkspaceJobData } from '@common/workspace/workspace-job'

export interface AnalysisRunJobData extends WorkspaceJobData {
  analysisId: string
  /** 提交时的 attempt；与分析任务当前 attempt 不一致的任务已过期，直接跳过 */
  attempt: number
}

export interface AnalysisRunJobResult {
  analysisId: string
  skipped: boolean
}

export function analysisRunJobId(analysisId: string, attempt: number): string {
  return `${analysisId}-run-${attempt}`
}

/** 被分析视频的存储 key，按分析任务 id 组织，重新分析时复用 */
export function analysisSourceStorageKey(analysisId: string, extension: string): string {
  return `video-analysis/${analysisId}/source.${extension}`
}
