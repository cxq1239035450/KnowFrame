/**
 * @file 企业工作空间入口
 * @description 先校验目录与访问密钥，再挂载路由和页签。只有获得授权的企业才可以进入，单企业自动进入，多企业首次由用户选择。
 */
import { BankOutlined, PlusOutlined } from '@ant-design/icons'
import type { WorkspaceDirectory } from '@knowframe/shared'
import { Alert, App, Button, Card, Flex, Form, Input, Select, Spin, Typography } from 'antd'
import { useEffect, useState, type ReactNode } from 'react'
import { useWorkspaceDirectory } from '@/features/enterprise/api/workspace.api'
import { ProfileCreateModal } from '@/features/enterprise/components/ProfileCreateModal'
import { ApiError, getErrorMessage } from '@/lib/request'
import {
  changeWorkspaceAccess,
  currentWorkspaceId,
  enterWorkspace,
  hasWorkspaceAccessKey,
} from '@/lib/workspace'
import { WorkspaceContext } from '@/lib/workspace-context'
import { ENTERPRISE_PATH } from './navigation'
import { workspaceDestination } from './workspace-navigation'
import '../styles/workspace.css'

function AccessForm(): React.JSX.Element {
  const { message } = App.useApp()
  const signIn = ({ accessKey }: { accessKey: string }): void => {
    try {
      changeWorkspaceAccess(accessKey.trim())
    } catch {
      message.error('请检查访问密钥，并确认浏览器允许使用会话存储。')
    }
  }
  return (
    <Form layout="vertical" onFinish={signIn} autoComplete="off">
      {hasWorkspaceAccessKey && (
        <Alert type="warning" showIcon title="访问密钥无效或已失效，请重新输入。" />
      )}
      <Form.Item
        name="accessKey"
        label="工作空间访问密钥"
        rules={[{ required: true, whitespace: true, message: '请输入访问密钥' }]}
      >
        <Input.Password autoComplete="off" placeholder="输入管理员提供的密钥" />
      </Form.Item>
      <Button block htmlType="submit" type="primary">
        进入工作空间
      </Button>
    </Form>
  )
}

function WorkspaceStart({ directory }: { directory: WorkspaceDirectory }): React.JSX.Element {
  const [creating, setCreating] = useState(false)
  const { message } = App.useApp()
  const enter = (id: string, path: string): void => {
    try {
      enterWorkspace(id, path)
    } catch {
      message.error('请允许浏览器使用会话存储后再进入工作空间。')
    }
  }
  return (
    <Flex vertical gap={16}>
      {directory.items.length ? (
        <>
          <Typography.Text type="secondary">
            请选择本次要使用的企业。各企业的知识、任务和作品独立保存。
          </Typography.Text>
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            aria-label="选择企业工作空间"
            placeholder="搜索或选择企业"
            options={directory.items.map(item => ({ value: item.id, label: item.name }))}
            onChange={id => enter(id, workspaceDestination(window.location))}
          />
        </>
      ) : (
        <Typography.Text type="secondary">
          {directory.canCreate
            ? '先填写企业官网，创建第一个工作空间。'
            : '当前没有可访问的企业，请联系管理员。'}
        </Typography.Text>
      )}
      {directory.canCreate && (
        <Button
          icon={<PlusOutlined />}
          type={directory.items.length ? 'default' : 'primary'}
          onClick={() => setCreating(true)}
        >
          新建企业工作空间
        </Button>
      )}
      {hasWorkspaceAccessKey && (
        <Button type="link" onClick={() => changeWorkspaceAccess()}>
          退出并切换密钥
        </Button>
      )}
      {creating && (
        <ProfileCreateModal
          onClose={() => setCreating(false)}
          onCreated={profile => enter(profile.id, ENTERPRISE_PATH)}
        />
      )}
    </Flex>
  )
}

export function WorkspaceGate({ children }: { children: ReactNode }): React.JSX.Element {
  const { data, error, refetch, isFetching } = useWorkspaceDirectory()
  const current = data?.items.find(item => item.id === currentWorkspaceId())
  const unauthorized = error instanceof ApiError && error.status === 401
  useEffect(() => {
    // 浏览器从后退缓存恢复整页时重新校验当前密钥，避免恢复已退出空间中的页签。
    const onShow = (event: PageTransitionEvent): void => {
      if (event.persisted) window.location.replace(workspaceDestination(window.location))
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])
  if (data && current && !unauthorized && !(error instanceof ApiError && error.status === 403))
    return (
      <WorkspaceContext.Provider value={{ current, directory: data }}>
        {children}
      </WorkspaceContext.Provider>
    )
  return (
    <main className="workspace-gate">
      <Card className="workspace-card">
        <Flex vertical gap={20}>
          <Flex align="center" gap={12}>
            <BankOutlined className="workspace-mark" />
            <Typography.Title level={4} style={{ margin: 0 }}>
              KnowFrame 工作空间
            </Typography.Title>
          </Flex>
          {unauthorized ? (
            <AccessForm />
          ) : error ? (
            <Alert
              type="error"
              title="读取工作空间失败"
              showIcon
              description={getErrorMessage(error)}
              action={
                <Button loading={isFetching} onClick={() => void refetch()}>
                  重试
                </Button>
              }
            />
          ) : data ? (
            <WorkspaceStart directory={data} />
          ) : (
            <Spin aria-label="正在加载企业工作空间" />
          )}
        </Flex>
      </Card>
    </main>
  )
}
