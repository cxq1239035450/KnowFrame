/**
 * @file 当前企业画像页
 * @description 仅加载当前工作空间的画像，地址参数不能切换企业。管理员可从这里新建企业，创建成功后整页进入新工作空间。
 */
import { PlusOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Skeleton } from 'antd'
import { HelpTip } from '@/components/HelpTip'
import { PageHeader } from '@/components/PageHeader'
import { useEnterpriseProfile } from '@/features/enterprise/api/enterprise.api'
import { ProfileCreateModal } from '@/features/enterprise/components/ProfileCreateModal'
import { ProfileTab } from '@/features/enterprise/components/ProfileTab'
import { useEnterpriseParams } from '@/features/enterprise/hooks/useEnterpriseParams'
import { getErrorMessage } from '@/lib/request'
import { enterWorkspace, forgetWorkspace } from '@/lib/workspace'
import { useWorkspace } from '@/lib/workspace-context'

export function EnterprisePage(): React.JSX.Element {
  const { current, directory } = useWorkspace()
  const { creating, setCreating } = useEnterpriseParams()
  const { message } = App.useApp()
  const profile = useEnterpriseProfile(current.id)
  return (
    <div>
      <PageHeader
        title="企业画像"
        description={
          <>
            确认企业画像，作为采集和创作的依据。{' '}
            <HelpTip title="画像中的产品、应用场景、卖点与关键词会用于情报采集、视频分析和脚本创作；画像完成后创建行业采集配置即可开始采集。" />
          </>
        }
        extra={
          directory.canCreate && (
            <Button icon={<PlusOutlined />} onClick={() => setCreating(true)}>
              新建企业工作空间
            </Button>
          )
        }
      />
      {profile.error ? (
        <Alert
          type="error"
          showIcon
          title={'读取企业画像失败：' + getErrorMessage(profile.error)}
          action={<Button onClick={() => void profile.refetch()}>重试</Button>}
        />
      ) : profile.data ? (
        <ProfileTab
          profile={profile.data}
          onDeleted={directory.canCreate ? forgetWorkspace : undefined}
        />
      ) : (
        <Card size="small">
          <Skeleton active paragraph={{ rows: 6 }} />
        </Card>
      )}
      {directory.canCreate && creating && (
        <ProfileCreateModal
          onClose={() => setCreating(false)}
          onCreated={created => {
            try {
              enterWorkspace(created.id, '/enterprise')
            } catch {
              setCreating(false)
              message.warning('企业已创建，请允许浏览器使用会话存储后切换企业。')
            }
          }}
        />
      )}
    </div>
  )
}
