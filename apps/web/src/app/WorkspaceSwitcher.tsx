/**
 * @file 顶部企业工作空间切换器
 * @description 从已授权的简要目录中切换企业，支持搜索、管理企业和退出密钥登录，不在业务页加载其他企业的画像正文。
 */
import { BankOutlined, LogoutOutlined, PlusOutlined } from '@ant-design/icons'
import { useQueryClient } from '@tanstack/react-query'
import { App, Button, Flex, Select, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import {
  changeWorkspaceAccess,
  enterWorkspace,
  hasWorkspaceAccessKey,
  WORKSPACE_DIRECTORY_KEY,
} from '@/lib/workspace'
import { useWorkspace } from '@/lib/workspace-context'
import { ENTERPRISE_PATH } from './navigation'
import { workspaceDestination } from './workspace-navigation'

export function WorkspaceSwitcher(): React.JSX.Element {
  const { directory, current } = useWorkspace()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const openProfile = (create: boolean): void => {
    setOpen(false)
    void navigate(ENTERPRISE_PATH + (create ? '?create=1' : ''))
  }
  return (
    <Select
      aria-label="切换企业工作空间"
      className="workspace-switcher"
      title={current.name}
      variant="filled"
      prefix={<BankOutlined />}
      value={current.id}
      showSearch={{ optionFilterProp: 'label' }}
      popupMatchSelectWidth={284}
      options={directory.items.map(item => ({ value: item.id, label: item.name }))}
      open={open}
      onOpenChange={open => {
        setOpen(open)
        if (open) void queryClient.invalidateQueries({ queryKey: WORKSPACE_DIRECTORY_KEY })
      }}
      onChange={id => {
        try {
          enterWorkspace(id, workspaceDestination(window.location))
        } catch {
          message.error('请允许浏览器使用会话存储后再切换企业。')
        }
      }}
      popupRender={menu => (
        <>
          <Typography.Text className="workspace-list-label" type="secondary">
            {directory.items.length > 1 ? '切换企业前请先保存编辑内容' : '当前企业工作空间'}
          </Typography.Text>
          {menu}
          <Flex
            vertical
            align="start"
            className="workspace-shortcuts"
            onMouseDown={event => event.preventDefault()}
          >
            <Button type="text" icon={<BankOutlined />} onClick={() => openProfile(false)}>
              查看当前企业画像
            </Button>
            {directory.canCreate && (
              <Button type="text" icon={<PlusOutlined />} onClick={() => openProfile(true)}>
                新建企业工作空间
              </Button>
            )}
            {hasWorkspaceAccessKey && (
              <Button type="text" icon={<LogoutOutlined />} onClick={() => changeWorkspaceAccess()}>
                退出并切换密钥
              </Button>
            )}
          </Flex>
        </>
      )}
    />
  )
}
