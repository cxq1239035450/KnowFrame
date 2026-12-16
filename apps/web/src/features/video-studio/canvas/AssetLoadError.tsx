/**
 * @file 画布素材读取异常提示
 * @description 区分无权限和可重新加载的查询错误，重试仅读取当前素材，不提交生成任务。
 */
import { Button } from 'antd'
import { ApiError } from '@/lib/request'

export function AssetLoadError({
  label,
  error,
  refetch,
}: {
  label: string
  error: Error
  refetch: () => Promise<unknown>
}): React.JSX.Element {
  const restricted = error instanceof ApiError && (error.status === 401 || error.status === 403)
  return (
    <div role="alert" className="kf-asset-row">
      <span className="kf-canvas-meta">{restricted ? `无权查看${label}` : `${label}加载失败`}</span>
      {!restricted && (
        <Button size="small" type="link" onClick={() => void refetch()}>
          重新加载
        </Button>
      )}
    </div>
  )
}
