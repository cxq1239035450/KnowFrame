/**
 * @file 首页助手队列任务
 * @description 定义 assistant 队列中回答任务的数据结构与确定性 jobId。
 */
import type { WorkspaceJobData } from '@common/workspace/workspace-job'

export interface AssistantReplyJobData extends WorkspaceJobData {
  /** Agent 回答（role=assistant）的消息 id */
  messageId: string
  /** 提交时的 attempt；与消息当前 attempt 不一致的任务已过期，直接跳过 */
  attempt: number
}

export interface AssistantReplyJobResult {
  messageId: string
  skipped: boolean
}

export function assistantReplyJobId(messageId: string, attempt: number): string {
  return `${messageId}-reply-${attempt}`
}
