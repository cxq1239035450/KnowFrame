/**
 * @file Query 客户端
 * @description 全局 TanStack Query 配置：业务错误（4xx）不重试，403 时重新校验工作空间权限，网络与服务端错误最多重试 2 次。
 */
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './request'
import { WORKSPACE_DIRECTORY_KEY } from './workspace'

function revalidateAccess(error: unknown): void {
  if (error instanceof ApiError && error.status === 403) {
    void queryClient.invalidateQueries(
      { queryKey: WORKSPACE_DIRECTORY_KEY },
      { cancelRefetch: false },
    )
  }
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.queryKey[0] !== WORKSPACE_DIRECTORY_KEY[0]) revalidateAccess(error)
    },
  }),
  mutationCache: new MutationCache({ onError: revalidateAccess }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
        return failureCount < 2
      },
    },
  },
})
