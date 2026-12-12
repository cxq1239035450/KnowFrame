/**
 * @file 当前企业画像状态提醒
 * @description 采集前提醒等待或重新生成当前企业的画像，已完成时不占用页面空间。
 */
import { EnterpriseProfileStatus } from '@knowframe/shared'
import { Alert, Button } from 'antd'
import { Link } from 'react-router'
import { ENTERPRISE_PATH } from '@/app/navigation'
import { useWorkspace } from '@/lib/workspace-context'

export function EnterpriseProfileRequiredAlert(): React.JSX.Element | null {
  const { current } = useWorkspace()
  if (current.status === EnterpriseProfileStatus.COMPLETED) return null
  const pending = current.status === EnterpriseProfileStatus.GENERATING
  return (
    <Alert
      type={pending ? 'info' : 'warning'}
      showIcon
      style={{ marginBottom: 12 }}
      title={
        pending
          ? '企业画像生成中，完成后可新建采集。'
          : '企业画像生成失败，请重新生成后再发起采集。'
      }
      action={
        <Link to={ENTERPRISE_PATH}>
          <Button size="small">{pending ? '查看进度' : '查看企业画像'}</Button>
        </Link>
      }
    />
  )
}
