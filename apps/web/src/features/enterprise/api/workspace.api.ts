/**
 * @file 企业工作空间目录查询
 * @description 业务页启动前读取允许访问的空间摘要，画像生成期间刷新状态，未认证时由入口展示密钥表单。
 */
import {
  EnterpriseProfileStatus,
  WorkspaceDirectorySchema,
  type WorkspaceDirectory,
} from '@knowframe/shared'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { request } from '@/lib/request'
import { bindWorkspace, currentWorkspaceId, WORKSPACE_DIRECTORY_KEY } from '@/lib/workspace'

export function useWorkspaceDirectory(): UseQueryResult<WorkspaceDirectory> {
  return useQuery({
    queryKey: WORKSPACE_DIRECTORY_KEY,
    queryFn: async ({ signal }) => {
      const data = await request('/workspaces', { schema: WorkspaceDirectorySchema, signal })
      signal.throwIfAborted()
      bindWorkspace(data)
      return data
    },
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchInterval: ({ state }) =>
      state.data?.items.some(
        item =>
          item.id === currentWorkspaceId() && item.status === EnterpriseProfileStatus.GENERATING,
      )
        ? 3000
        : false,
  })
}
