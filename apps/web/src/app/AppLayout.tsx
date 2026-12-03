/**
 * @file 应用布局
 * @description 左侧导航（任务编排、情报中心、知识库）+ 右侧内容区，导航高亮跟随当前路由。
 */
import { BookOutlined, RadarChartOutlined, ScheduleOutlined } from '@ant-design/icons'
import { Layout, Menu, Typography } from 'antd'
import { Outlet, useLocation, useNavigate } from 'react-router'

const NAV_ITEMS = [
  { key: '/tasks', icon: <ScheduleOutlined />, label: '任务编排' },
  { key: '/intel', icon: <RadarChartOutlined />, label: '情报中心' },
  { key: '/knowledge', icon: <BookOutlined />, label: '知识库' },
]

export function AppLayout(): React.JSX.Element {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const selectedKey = NAV_ITEMS.find(item => pathname.startsWith(item.key))?.key ?? '/tasks'

  return (
    <Layout className="app-layout">
      <Layout.Sider width={208} theme="light" className="app-sider">
        <Typography.Title level={4} className="app-logo">
          KnowFrame
        </Typography.Title>
        <Menu mode="inline" selectedKeys={[selectedKey]} items={NAV_ITEMS} onClick={({ key }) => navigate(key)} />
      </Layout.Sider>
      <Layout.Content className="app-content">
        <Outlet />
      </Layout.Content>
    </Layout>
  )
}
