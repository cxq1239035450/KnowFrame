/**
 * @file 页签栏
 * @description 顶部栏中间的页签：每个打开过的页面一个页签（情报中心显示当前子视图名称），点击切换、叉号关闭（首页固定不能关闭）；右键页签或点击右侧“更多”按钮可刷新、关闭、关闭其他或关闭全部。
 */
import {
  CloseCircleOutlined,
  CloseOutlined,
  DownOutlined,
  ReloadOutlined,
  SwapOutlined,
} from '@ant-design/icons'
import { Button, Dropdown, type MenuProps, Tabs } from 'antd'
import { HOME_PATH, pageTabLabel } from './navigation'
import type { PageTabsController } from './usePageTabs'

type TabCommand = 'refresh' | 'close' | 'close-others' | 'close-all'

function commandItems(path: string, tabCount: number): MenuProps['items'] {
  return [
    { key: 'refresh', icon: <ReloadOutlined />, label: '刷新页面' },
    { key: 'close', icon: <CloseOutlined />, label: '关闭', disabled: path === HOME_PATH },
    {
      key: 'close-others',
      icon: <SwapOutlined />,
      label: '关闭其他',
      disabled: tabCount <= (path === HOME_PATH ? 1 : 2),
    },
    { key: 'close-all', icon: <CloseCircleOutlined />, label: '关闭全部', disabled: tabCount <= 1 },
  ]
}

interface PageTabsBarProps {
  controller: PageTabsController
}

export function PageTabsBar({ controller }: PageTabsBarProps): React.JSX.Element {
  const { tabs, activePath } = controller

  const run = (command: TabCommand, path: string): void => {
    if (command === 'refresh') controller.refresh(path)
    else if (command === 'close') controller.close(path)
    else if (command === 'close-others') controller.closeOthers(path)
    else controller.closeAll()
  }

  const menuFor = (path: string): MenuProps => ({
    items: commandItems(path, tabs.length),
    onClick: ({ key, domEvent }) => {
      domEvent.stopPropagation()
      run(key as TabCommand, path)
    },
  })

  return (
    <Tabs
      className="app-page-tabs"
      type="editable-card"
      size="small"
      hideAdd
      activeKey={activePath ?? ''}
      onChange={controller.select}
      onEdit={(key, action) => {
        if (action === 'remove' && typeof key === 'string') controller.close(key)
      }}
      items={tabs.map(tab => ({
        key: tab.path,
        closable: tab.path !== HOME_PATH,
        label: (
          <Dropdown trigger={['contextMenu']} menu={menuFor(tab.path)}>
            <span>{pageTabLabel(tab.url) ?? tab.path}</span>
          </Dropdown>
        ),
      }))}
      tabBarExtraContent={{
        right: activePath ? (
          <Dropdown menu={menuFor(activePath)} placement="bottomRight">
            <Button type="text" size="small" icon={<DownOutlined />} aria-label="页签操作" />
          </Dropdown>
        ) : null,
      }}
    />
  )
}
