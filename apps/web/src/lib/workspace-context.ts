/**
 * @file 当前企业上下文
 * @description 业务组件读取工作空间摘要与管理能力。绑定成功前不渲染业务页，页面参数不参与企业选择。
 */
import { createContext, useContext } from 'react'
import {
  EnterpriseProfileStatus,
  type WorkspaceDirectory,
  type WorkspaceSummary,
} from '@knowframe/shared'

interface WorkspaceContextValue {
  current: WorkspaceSummary
  directory: WorkspaceDirectory
}
export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext)
  if (!context) throw new Error('工作空间尚未加载')
  return context
}

export function useWorkspaceReady(): boolean {
  return useWorkspace().current.status === EnterpriseProfileStatus.COMPLETED
}
