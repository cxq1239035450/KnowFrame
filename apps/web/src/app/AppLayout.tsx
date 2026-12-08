/**
 * @file 应用布局
 * @description 左侧导航（首页、情报中心、视频分析、视频生成、知识库、入库审批，入库审批带待审批数量角标）+ 右侧内容区，导航高亮跟随当前路由，未匹配的路径高亮首页。
 */
import {
  AuditOutlined,
  BookOutlined,
  FundViewOutlined,
  HomeOutlined,
  RadarChartOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons'
import { Badge, Flex, Layout, Menu, Typography } from 'antd'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { usePendingApprovalCount } from '@/features/knowledge-approvals/api/knowledge-approvals.api'

const HOME_PATH = '/'
const APPROVALS_PATH = '/knowledge-approvals'

const NAV_ITEMS = [
  { key: HOME_PATH, icon: <HomeOutlined />, label: '首页' },
  { key: '/intel', icon: <RadarChartOutlined />, label: '情报中心' },
  { key: '/video-analysis', icon: <FundViewOutlined />, label: '视频分析' },
  { key: '/video-studio', icon: <VideoCameraOutlined />, label: '视频生成' },
  { key: '/knowledge', icon: <BookOutlined />, label: '知识库' },
  { key: APPROVALS_PATH, icon: <AuditOutlined />, label: '入库审批' },
]

/** 按路径段匹配，避免 /knowledge 同时匹配 /knowledge-approvals；首页只精确匹配 */
function matchNavKey(pathname: string): string {
  const item = NAV_ITEMS.find(
    nav => pathname === nav.key || (nav.key !== HOME_PATH && pathname.startsWith(`${nav.key}/`)),
  )
  return item?.key ?? HOME_PATH
}

export function AppLayout(): React.JSX.Element {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const pending = usePendingApprovalCount()

  const items = NAV_ITEMS.map(item =>
    item.key === APPROVALS_PATH
      ? {
          ...item,
          label: (
            <Flex justify="space-between" align="center">
              <span>{item.label}</span>
              <Badge count={pending} size="small" overflowCount={99} />
            </Flex>
          ),
        }
      : item,
  )

  return (
    <Layout className="app-layout">
      <Layout.Sider width={208} theme="light" className="app-sider">
        <Typography.Title level={4} className="app-logo">
          KnowFrame
        </Typography.Title>
        <Menu
          mode="inline"
          selectedKeys={[matchNavKey(pathname)]}
          items={items}
          onClick={({ key }) => navigate(key)}
        />
      </Layout.Sider>
      <Layout.Content className="app-content">
        <Outlet />
      </Layout.Content>
    </Layout>
  )
}
