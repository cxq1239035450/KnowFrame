/**
 * @file 左侧菜单
 * @description 按导航配置展示图标和可收起的分组，保留页签参数和审批计数，窄屏选择页面后关闭导航。
 */
import {
  AuditOutlined,
  ApartmentOutlined,
  ReadOutlined,
  FundProjectionScreenOutlined,
  FireOutlined,
  TeamOutlined,
  PlaySquareOutlined,
  VideoCameraAddOutlined,
  ScissorOutlined,
  SendOutlined,
  DatabaseOutlined,
  ProfileOutlined,
  BankOutlined,
  FileSearchOutlined,
  BuildOutlined,
  PictureOutlined,
  HomeOutlined,
  IdcardOutlined,
  RadarChartOutlined,
  SettingOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons'
import { Badge, Flex, Layout, Menu, type MenuProps, Typography } from 'antd'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { usePendingApprovalCount } from '@/features/knowledge-approvals/api/knowledge-approvals.api'
import {
  APPROVALS_PATH,
  KNOWLEDGE_PATH,
  KNOWLEDGE_GRAPH_URL,
  INTEL_PATH,
  ENTERPRISE_PATH,
  VIDEO_ANALYSIS_PATH,
  VIDEO_STUDIO_PATH,
  VIDEO_PRODUCTION_PATH,
  VIDEO_EDITING_PATH,
  VIDEO_PUBLISHING_PATH,
  ASSET_LIBRARY_PATH,
  CHARACTER_LIBRARY_PATH,
  tabNavKey,
  findPage,
  NAV_GROUP_KEYS,
  NAV_TREE,
  navAncestors,
  type NavIconName,
  navKeyFor,
  type NavNode,
  navTarget,
} from './navigation'

const ICONS: Record<NavIconName, React.ReactNode> = {
  home: <HomeOutlined />,
  insight: <RadarChartOutlined />,
  create: <VideoCameraOutlined />,
  review: <AuditOutlined />,
  settings: <SettingOutlined />,
}

const LEAF_ICONS: Record<string, React.ReactNode> = {
  [tabNavKey(INTEL_PATH, 'news')]: <ReadOutlined />,
  [tabNavKey(INTEL_PATH, 'videos')]: <FireOutlined />,
  [tabNavKey(INTEL_PATH, 'personas')]: <TeamOutlined />,
  [tabNavKey(INTEL_PATH, 'collections')]: <DatabaseOutlined />,
  [tabNavKey(INTEL_PATH, 'topics')]: <ProfileOutlined />,
  [VIDEO_ANALYSIS_PATH]: <FundProjectionScreenOutlined />,
  [VIDEO_STUDIO_PATH]: <PlaySquareOutlined />,
  [VIDEO_PRODUCTION_PATH]: <VideoCameraAddOutlined />,
  [VIDEO_EDITING_PATH]: <ScissorOutlined />,
  [VIDEO_PUBLISHING_PATH]: <SendOutlined />,
  [ASSET_LIBRARY_PATH]: <PictureOutlined />,
  [CHARACTER_LIBRARY_PATH]: <IdcardOutlined />,
  [APPROVALS_PATH]: <FileSearchOutlined />,
  [KNOWLEDGE_PATH]: <BuildOutlined />,
  [KNOWLEDGE_GRAPH_URL]: <ApartmentOutlined />,
  [ENTERPRISE_PATH]: <BankOutlined />,
}

type MenuItems = NonNullable<MenuProps['items']>

function toMenuItems(nodes: readonly NavNode[], pending: number): MenuItems {
  return nodes.map(node => {
    const icon = node.icon ? ICONS[node.icon] : LEAF_ICONS[node.key]
    if (node.children) {
      return {
        key: node.key,
        icon,
        label: node.label,
        children: toMenuItems(node.children, pending),
      }
    }
    const label =
      node.key === APPROVALS_PATH ? (
        <Flex justify="space-between" align="center">
          <span>{node.label}</span>
          <Badge count={pending} size="small" overflowCount={99} />
        </Flex>
      ) : (
        node.label
      )
    return { key: node.key, icon, label }
  })
}

interface AppSiderProps {
  onNavigate?: () => void
  collapsed: boolean
  urlOf: (path: string) => string | undefined
}

export function AppSider({ collapsed, urlOf, onNavigate }: AppSiderProps): React.JSX.Element {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const pending = usePendingApprovalCount()
  const selectedKey = navKeyFor(pathname, search)
  const [openKeys, setOpenKeys] = useState<string[]>(() => [...NAV_GROUP_KEYS])
  const [openedFor, setOpenedFor] = useState(selectedKey)

  // 地址变化时展开新选中项的上级分组，保留用户手动展开的其他分组
  if (openedFor !== selectedKey) {
    setOpenedFor(selectedKey)
    const ancestors = navAncestors(selectedKey ?? '')
    if (ancestors.some(key => !openKeys.includes(key))) {
      setOpenKeys(previous => [...new Set([...previous, ...ancestors])])
    }
  }

  const openProps: Pick<MenuProps, 'openKeys' | 'onOpenChange'> = collapsed
    ? {}
    : { openKeys, onOpenChange: setOpenKeys }

  return (
    <Layout.Sider
      width={216}
      collapsedWidth={68}
      collapsed={collapsed}
      trigger={null}
      theme="light"
      className="app-sider"
    >
      <div className="app-logo">
        <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#255ee8" />
          <path d="M8 7h4v18H8zM21 7h5l-8 9 8 9h-5l-8-9z" fill="white" />
          <path d="M20 16l5-5v10z" fill="#75e6cd" />
        </svg>
        {!collapsed && <Typography.Text className="app-logo-text">KnowFrame</Typography.Text>}
      </div>
      <Menu
        inlineIndent={14}
        mode="inline"
        selectedKeys={selectedKey ? [selectedKey] : []}
        items={toMenuItems(NAV_TREE, pending)}
        onClick={({ key }) => {
          const path = key.split('?')[0] ?? key
          const page = findPage(path)
          if (page) {
            void navigate(navTarget(key, urlOf(page.path)))
            onNavigate?.()
          }
        }}
        {...openProps}
      />
    </Layout.Sider>
  )
}
