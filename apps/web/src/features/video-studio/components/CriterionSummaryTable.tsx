/**
 * @file 各维度均分与分布表
 * @description 汇总结果中每个评分维度的平均分、评分次数与 5 到 1 分的分布条。
 */
import type { VideoRatingSummary } from '@knowframe/shared'
import { Flex, Progress, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { buildDistribution, formatAverage } from '../rating-summary'

type Criterion = VideoRatingSummary['criteria'][number]

function DistributionBars({ distribution }: Pick<Criterion, 'distribution'>): React.JSX.Element {
  return (
    <Flex vertical gap={2}>
      {buildDistribution(distribution).map(bar => (
        <Flex key={bar.score} gap={8} align="center">
          <Typography.Text type="secondary" style={{ width: 32, fontSize: 12 }}>
            {bar.score} 分
          </Typography.Text>
          <Progress
            percent={bar.percent}
            size="small"
            showInfo={false}
            style={{ width: 160, margin: 0 }}
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {bar.count} 次
          </Typography.Text>
        </Flex>
      ))}
    </Flex>
  )
}

const COLUMNS: ColumnsType<Criterion> = [
  {
    title: '维度',
    dataIndex: 'label',
    width: 140,
    render: (label: string) => <strong>{label}</strong>,
  },
  { title: '平均分', dataIndex: 'average', width: 100, render: formatAverage },
  { title: '评分数', dataIndex: 'count', width: 100 },
  {
    title: '分数分布',
    key: 'distribution',
    render: (_, criterion) => <DistributionBars distribution={criterion.distribution} />,
  },
]

export function CriterionSummaryTable({ criteria }: { criteria: Criterion[] }): React.JSX.Element {
  return (
    <Table rowKey="key" size="small" columns={COLUMNS} dataSource={criteria} pagination={false} />
  )
}
