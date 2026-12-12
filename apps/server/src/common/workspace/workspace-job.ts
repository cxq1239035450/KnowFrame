/**
 * @file 工作空间队列数据
 * @description 生产者只从运行上下文写入空间编号。创建企业时由调用方明确传入新企业编号，避免沿用发起操作的旧空间。
 */
import { currentWorkspaceId } from './workspace-context'

/** 旧任务缺少此字段，消费时只能通过已有业务记录的归属恢复。 */
export interface WorkspaceJobData {
  workspaceId?: string
}

export function workspaceJob<T extends object>(
  data: T,
  workspaceId = currentWorkspaceId(),
): T & WorkspaceJobData {
  const payload: T & WorkspaceJobData = { ...data }
  if (workspaceId) payload.workspaceId = workspaceId
  else delete payload.workspaceId
  return payload
}
