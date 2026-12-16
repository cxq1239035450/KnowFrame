/**
 * @file 审核过期提示
 * @description 已完成的生成前审核不再对应当前内容时显示的警示：逐条列出过期原因（服务端给出的变更与页面上未送审的修改），可附带“重新审核”入口；用户也可以在生成时确认跳过审核。没有原因时不渲染。
 */
import { Alert, Button, Tooltip } from 'antd'

interface ReviewStaleAlertProps {
  reasons: readonly string[]
  onReview?: () => void
  reviewLabel?: string
  /** 重新审核不可用的原因 */
  blockedReason?: string
  size?: 'small' | 'default'
}

export function ReviewStaleAlert({
  reasons,
  onReview,
  reviewLabel = '重新审核',
  blockedReason,
  size = 'default',
}: ReviewStaleAlertProps): React.JSX.Element | null {
  if (!reasons.length) return null
  return (
    <Alert
      type="warning"
      showIcon
      className="video-review-stale"
      title="审核结论已过期，建议重新审核后再生成"
      description={
        <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: size === 'small' ? 12 : 14 }}>
          {reasons.map(reason => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      }
      action={
        onReview && (
          <Tooltip title={blockedReason}>
            <Button size="small" disabled={Boolean(blockedReason)} onClick={onReview}>
              {reviewLabel}
            </Button>
          </Tooltip>
        )
      }
    />
  )
}
