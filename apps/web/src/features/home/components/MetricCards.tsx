/**
 * @file 核心数字卡片
 * @description 展示各模块的核心数字与补充说明，点击卡片进入对应功能页。
 */
import type { DashboardMetric } from '@knowframe/shared'
import { Card, Col, Flex, Row, Statistic, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { sectionPath } from '../home'
import { SectionTag } from './SectionTag'

export function MetricCards({
  metrics,
}: {
  metrics: readonly DashboardMetric[]
}): React.JSX.Element {
  const navigate = useNavigate()
  return (
    <Row gutter={[12, 12]}>
      {metrics.map(metric => (
        <Col key={metric.key} xs={12} md={8} lg={6} xxl={4}>
          <Card
            size="small"
            hoverable
            style={{ height: '100%' }}
            onClick={() => navigate(sectionPath(metric.section))}
          >
            <Statistic
              title={
                <Flex justify="space-between" align="center" gap={8}>
                  <span>{metric.label}</span>
                  <SectionTag section={metric.section} />
                </Flex>
              }
              value={metric.value}
            />
            {metric.hint && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {metric.hint}
              </Typography.Text>
            )}
          </Card>
        </Col>
      ))}
    </Row>
  )
}
