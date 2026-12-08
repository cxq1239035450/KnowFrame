/**
 * @file 视频分析队列任务
 * @description 定义 video-analysis 队列中分析任务的数据结构与确定性 jobId；校验任务在 video-review 队列中，定义见 review/video-review.jobs。
 */

export interface AnalysisRunJobData {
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
