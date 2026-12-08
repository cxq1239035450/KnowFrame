/**
 * @file 评分汇总结果
 * @description 展示汇总范围与评分条数、最强与最弱维度、各维度均分与分布、高频标签与最近评语；没有评分时显示空状态。
 */
import type { VideoRatingSummary } from '@knowframe/shared'
import { Card, Col, Empty, Flex, Row, Statistic, Tag, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { formatHighlight, summaryScopeLabel } from '../rating-summary'
import { CriterionSummaryTable } from './CriterionSummaryTable'

export function SummaryResult({ summary }: { summary: VideoRatingSummary }): React.JSX.Element {
  const stats = [
    { title: `范围：${summaryScopeLabel(summary)}`, value: `${summary.count} 条评分` },
    { title: '最弱项', value: formatHighlight(summary.weakest) },
    { title: '最强项', value: formatHighlight(summary.strongest) },
  ]

  return (
    <Flex vertical gap={16}>
      <Row gutter={[16, 16]}>
        {stats.map(stat => (
          <Col key={stat.title} xs={24} md={8}>
            <Card size="small">
              <Statistic title={stat.title} value={stat.value} />
            </Card>
          </Col>
        ))}
      </Row>
      {summary.count === 0 ? (
        <Card size="small">
          <Empty description="当前筛选条件下没有评分。" />
        </Card>
      ) : (
        <>
          <Card title="各维度平均分与分布" size="small">
            <CriterionSummaryTable criteria={summary.criteria} />
          </Card>
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={10}>
              <Card title="高频标签" size="small">
                {summary.topTags.length === 0 ? (
                  <Typography.Text type="secondary">暂无标签</Typography.Text>
                ) : (
                  <Flex wrap gap={6}>
                    {summary.topTags.map(item => (
                      <Tag key={item.tag}>
                        {item.tag} × {item.count}
                      </Tag>
                    ))}
                  </Flex>
                )}
              </Card>
            </Col>
            <Col xs={24} lg={14}>
              <Card title="最近评语" size="small">
                {summary.recentComments.length === 0 ? (
                  <Typography.Text type="secondary">暂无评语</Typography.Text>
                ) : (
                  <Flex vertical gap={8}>
                    {summary.recentComments.map((item, index) => (
                      <Flex key={`${item.createdAt}-${index}`} vertical>
                        <span className="pre-wrap">{item.comment}</span>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {formatDateTime(item.createdAt)}
                        </Typography.Text>
                      </Flex>
                    ))}
                  </Flex>
                )}
              </Card>
            </Col>
          </Row>
        </>
      )}
    </Flex>
  )
}
