/**
 * @file 顶部栏
 * @description 整合菜单控制、页签操作、企业切换、功能快速访问和后台任务通知。
 */
import { MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons'
import { Button, Layout } from 'antd'
import { TaskNotificationBell } from '@/features/task-center/components/TaskNotificationBell'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'
import { QuickJump } from './QuickJump'
import { PageTabsBar } from './PageTabsBar'
import type { PageTabsController } from './usePageTabs'

interface AppHeaderProps {
  collapsed: boolean
  onToggleCollapsed: () => void
  tabs: PageTabsController
}

export function AppHeader({
  collapsed,
  onToggleCollapsed,
  tabs,
}: AppHeaderProps): React.JSX.Element {
  return (
    <Layout.Header className="app-header">
      <Button
        type="text"
        icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
        aria-label={collapsed ? '展开菜单' : '收起菜单'}
        onClick={onToggleCollapsed}
      />
      <PageTabsBar controller={tabs} />
      <WorkspaceSwitcher />
      <QuickJump urlOf={tabs.urlOf} />
      <TaskNotificationBell />
    </Layout.Header>
  )
}
