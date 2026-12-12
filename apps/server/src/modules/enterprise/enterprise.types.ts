/**
 * @file 企业画像模块类型
 * @description 定义 enterprise 队列中画像生成任务的数据结构及确定性 jobId；attempt 与画像当前的 attempt 一致时任务才执行，重新生成使旧任务过期。
 */
import type { WorkspaceJobData } from '@common/workspace/workspace-job'

export interface EnterpriseProfileJobData extends WorkspaceJobData {
  profileId: string
  attempt: number
}

export interface EnterpriseProfileJobResult {
  profileId: string
  skipped: boolean
}

export function profileJobId(profileId: string, attempt: number): string {
  return `${profileId}-profile-${attempt}`
}
