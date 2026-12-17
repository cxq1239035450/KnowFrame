/**
 * @file 调用记录查询错误提示
 * @description 读取失败时提供重试，权限失效时隐藏缓存记录并提示检查工作空间。
 */
import { Alert, Button } from 'antd'
import { ApiError, getErrorMessage } from '@/lib/request'

export function AgentCallError({
  error,
  onRetry,
}: {
  error: Error
  onRetry: () => void
}): React.JSX.Element {
  const forbidden = error instanceof ApiError && [401, 403].includes(error.status)
  return (
    <Alert
      type="error"
      showIcon
      title={
        forbidden
          ? '无权查看当前企业的调用记录，请检查工作空间与访问密钥。'
          : `读取调用记录失败，${getErrorMessage(error)}`
      }
      action={
        !forbidden && (
          <Button size="small" onClick={() => onRetry()}>
            重试
          </Button>
        )
      }
    />
  )
}
