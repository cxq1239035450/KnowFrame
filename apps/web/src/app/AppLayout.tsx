/**
 * @file 应用布局
 * @description 桌面侧栏保留收起状态，窄屏切换为抽屉导航。顶部栏下方缓存已打开页面；全屏工作台页面隐藏侧栏与顶部栏（仍保持挂载，退出后页签与状态不丢失）。
 */
import { Layout, Drawer } from 'antd'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { AppHeader } from './AppHeader'
import { AppSider } from './AppSider'
import { isImmersivePage } from './navigation'
import { PageCache } from './PageCache'
import { usePageTabs } from './usePageTabs'

const COLLAPSED_KEY = 'knowframe.sider-collapsed'

const narrowScreen = window.matchMedia('(max-width: 900px)')
function subscribeScreen(callback: () => void): () => void {
  narrowScreen.addEventListener('change', callback)
  return () => narrowScreen.removeEventListener('change', callback)
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export function AppLayout(): React.JSX.Element {
  const tabs = usePageTabs()
  const narrow = useSyncExternalStore(subscribeScreen, () => narrowScreen.matches)
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const immersive = isImmersivePage(tabs.activePath)

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
    } catch {
      // 无法写入存储时只是刷新后不记得收缩状态
    }
  }, [collapsed])

  return (
    <Layout className={immersive ? 'app-layout app-layout--immersive' : 'app-layout'}>
      {narrow ? (
        <Drawer
          placement="left"
          size={216}
          open={open && !immersive}
          closable={false}
          aria-label="主导航"
          onClose={() => setOpen(false)}
          styles={{ body: { padding: 0, display: 'flex' } }}
        >
          <AppSider collapsed={false} urlOf={tabs.urlOf} onNavigate={() => setOpen(false)} />
        </Drawer>
      ) : (
        <AppSider collapsed={collapsed} urlOf={tabs.urlOf} />
      )}
      <Layout className="app-main">
        <AppHeader
          collapsed={narrow ? !open : collapsed}
          onToggleCollapsed={() =>
            narrow ? setOpen(value => !value) : setCollapsed(value => !value)
          }
          tabs={tabs}
        />
        <Layout.Content className="app-content">
          <PageCache tabs={tabs.tabs} activePath={tabs.activePath} />
        </Layout.Content>
      </Layout>
    </Layout>
  )
}
