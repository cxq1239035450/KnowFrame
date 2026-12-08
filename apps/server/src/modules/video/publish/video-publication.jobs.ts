/**
 * @file 视频发布队列任务
 * @description 定义 video-publish 队列中发布任务的数据结构与确定性 jobId。
 */

export interface PublishJobData {
  publicationId: string
  /** 提交时的 attempt；与发布记录当前 attempt 不一致的任务已过期，直接跳过 */
  attempt: number
}

export interface PublishJobResult {
  publicationId: string
  skipped: boolean
}

export function publishJobId(publicationId: string, attempt: number): string {
  return `${publicationId}-publish-${attempt}`
}
