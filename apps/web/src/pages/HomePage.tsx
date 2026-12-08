/**
 * @file 首页
 * @description 组合首页：各模块核心数字卡片、全链路近 7 天产出对比图表与 Bot 双审监督分布图、智能运营与双审对话面板、待处理事项、最近动态与各指标分项趋势卡片；处理加载、错误与刷新状态。
 */
import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Col, Flex, Row, Skeleton, Typography } from 'antd'
import { useState } from 'react'
import { useDashboard } from '@/features/home/api/dashboard.api'
import { ActivityCard } from '@/features/home/components/ActivityCard'
import {
  AssistantPanel,
  type ExternalPromptTrigger,
} from '@/features/home/components/AssistantPanel'
import { AuditOverviewChart } from '@/features/home/components/AuditOverviewChart'
import { MetricCards } from '@/features/home/components/MetricCards'
import { PipelineOverviewChart } from '@/features/home/components/PipelineOverviewChart'
import { TodoCard } from '@/features/home/components/TodoCard'
import { TrendCards } from '@/features/home/components/TrendCards'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'

export function HomePage(): React.JSX.Element {
  const dashboard = useDashboard()
  const data = dashboard.data
  const [externalPrompt, setExternalPrompt] = useState<ExternalPromptTrigger | null>(null)

  const handleAskDiagnose = (content: string): void => {
    setExternalPrompt(prev => ({ seq: (prev?.seq ?? 0) + 1, content }))
  }

  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" align="center" gap={8} wrap>
        <Flex vertical gap={4}>
          <Typography.Title level={3} style={{ margin: 0 }}>
            首页
          </Typography.Title>
          <Typography.Text type="secondary">
            全链路数据、Bot 评分健康度与入库双审监督一览，可由首页助手诊断并在对话中确认执行分级操作。
          </Typography.Text>
        </Flex>
        <Flex align="center" gap={8}>
          {data && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              更新于 {formatDateTime(data.generatedAt)}
            </Typography.Text>
          )}
          <Button
            icon={<ReloadOutlined />}
            loading={dashboard.isFetching}
            onClick={() => void dashboard.refetch()}
          >
            刷新
          </Button>
        </Flex>
      </Flex>
      {dashboard.isError && (
        <Alert
          type="error"
          showIcon
          title="看板数据加载失败"
          description={getErrorMessage(dashboard.error)}
        />
      )}
      {dashboard.isPending ? <Skeleton active /> : data && <MetricCards metrics={data.metrics} />}
      {data && (
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={14}>
            <PipelineOverviewChart trends={data.trends} />
          </Col>
          <Col xs={24} lg={10}>
            <AuditOverviewChart
              scorecardAudit={data.scorecardAudit}
              candidateAudit={data.candidateAudit}
              onAskDiagnose={handleAskDiagnose}
            />
          </Col>
        </Row>
      )}
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} xl={15}>
          <AssistantPanel externalPrompt={externalPrompt} />
        </Col>
        <Col xs={24} xl={9}>
          <Flex vertical gap={16}>
            {data ? <TodoCard todos={data.todos} /> : dashboard.isPending && <Skeleton active />}
            {data && <ActivityCard activities={data.activities} />}
          </Flex>
        </Col>
      </Row>
      {data && <TrendCards trends={data.trends} />}
    </Flex>
  )
}
