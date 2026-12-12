/**
 * @file 首页
 * @description 运营工作台将助手、数据概览与待处理事项分区展示。窄屏按需切换但保留草稿，交给助手处理时返回对话。看板异常不影响发送。
 */
import { ApartmentOutlined, BarChartOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Flex, Segmented, Skeleton, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router'
import { KNOWLEDGE_GRAPH_URL } from '@/app/navigation'
import { useDashboard } from '@/features/home/api/dashboard.api'
import {
  AssistantPanel,
  type ExternalPromptTrigger,
} from '@/features/home/components/AssistantPanel'
import { HomeChartsDrawer } from '@/features/home/components/HomeChartsDrawer'
import { MetricList } from '@/features/home/components/MetricList'
import { TodoCard } from '@/features/home/components/TodoCard'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'

import '@/styles/home.css'

type WorkspaceView = 'chat' | 'dashboard'

export function HomePage(): React.JSX.Element {
  const [view, setView] = useState<WorkspaceView>('chat')
  const dashboard = useDashboard()
  const data = dashboard.data
  const [externalPrompt, setExternalPrompt] = useState<ExternalPromptTrigger | null>(null)
  const [chartsOpen, setChartsOpen] = useState(false)

  const askAgent = (content: string): void => {
    setView('chat')
    setExternalPrompt(prev => ({ seq: (prev?.seq ?? 0) + 1, content }))
  }

  return (
    <div className="home-layout" data-view={view}>
      <div className="home-view-switch">
        <Segmented<WorkspaceView>
          aria-label="切换首页内容"
          block
          options={[
            { label: '助手对话', value: 'chat' },
            { label: '运营看板', value: 'dashboard' },
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      <AssistantPanel externalPrompt={externalPrompt} />
      <aside className="home-aside" aria-label="运营概况与待处理事项">
        <Card
          size="small"
          title="运营概况"
          className="home-overview"
          extra={
            <Flex align="center" gap={4}>
              {data && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  <time dateTime={data.generatedAt} title={formatDateTime(data.generatedAt)}>
                    {formatDateTime(data.generatedAt).slice(11, 16)} 更新
                  </time>
                </Typography.Text>
              )}
              <Tooltip title="刷新看板数据">
                <Button
                  size="small"
                  type="text"
                  aria-label="刷新看板数据"
                  icon={<ReloadOutlined />}
                  loading={dashboard.isFetching}
                  onClick={() => void dashboard.refetch()}
                />
              </Tooltip>
            </Flex>
          }
        >
          <Flex vertical gap={10}>
            {dashboard.isError && (
              <Alert
                type="error"
                showIcon
                title="看板数据加载失败"
                description={getErrorMessage(dashboard.error)}
              />
            )}
            {dashboard.isPending ? (
              <Skeleton active paragraph={{ rows: 4 }} />
            ) : (
              data && <MetricList metrics={data.metrics} trends={data.trends} />
            )}
            <div className="home-overview-actions">
              <Button
                aria-label="数据概览，近 7 天趋势与双审监督"
                icon={<BarChartOutlined />}
                disabled={!data}
                onClick={() => setChartsOpen(true)}
              >
                趋势与双审
              </Button>
              <Link className="home-graph-link" to={KNOWLEDGE_GRAPH_URL}>
                <ApartmentOutlined /> 知识图谱
              </Link>
            </div>
          </Flex>
        </Card>
        {data && <TodoCard todos={data.todos} onAskAgent={askAgent} />}
      </aside>
      {data && (
        <HomeChartsDrawer
          open={chartsOpen}
          dashboard={data}
          onClose={() => setChartsOpen(false)}
          onAskDiagnose={askAgent}
        />
      )}
    </div>
  )
}
