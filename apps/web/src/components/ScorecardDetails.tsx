/**
 * @file bot 评分表详情
 * @description 展示一份已完成的评分表：结论、总分、校验 bot 与时间、总结、各维度分数与评语、问题列表（按严重程度排序）。
 */
import type { Scorecard } from '@knowframe/shared'
import { Flex, Progress, Table, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatDateTime } from '@/lib/format'
import {
  formatDimensionScore,
  formatTotalScore,
  getDimensionDescription,
  getDimensionPercent,
  getDimensionStatus,
  SEVERITY_META,
  sortIssues,
  VERDICT_META,
} from './scorecard'

type Dimension = Scorecard['dimensions'][number]
type Issue = Scorecard['issues'][number]

const ISSUE_COLUMNS: ColumnsType<Issue> = [
  {
    title: '严重程度',
    dataIndex: 'severity',
    width: 90,
    render: (severity: Issue['severity']) => (
      <Tag color={SEVERITY_META[severity].color}>{SEVERITY_META[severity].label}</Tag>
    ),
  },
  { title: '类型', dataIndex: 'type', width: 110 },
  { title: '描述', dataIndex: 'description' },
  {
    title: '定位',
    dataIndex: 'ref',
    width: 100,
    render: (ref: string | null) => ref ?? '—',
  },
]

export function ScorecardDetails({ scorecard }: { scorecard: Scorecard }): React.JSX.Element {
  const verdict = VERDICT_META[scorecard.verdict]

  const dimensionColumns: ColumnsType<Dimension> = [
    {
      title: '维度',
      dataIndex: 'label',
      width: 110,
      render: (label: string, item) => {
        const description = getDimensionDescription(scorecard.subject, item.key)
        return description ? <Tooltip title={description}>{label}</Tooltip> : label
      },
    },
    {
      title: '分数',
      dataIndex: 'score',
      width: 160,
      render: (score: number) => (
        <Progress
          size="small"
          percent={getDimensionPercent(score)}
          status={getDimensionStatus(score)}
          format={() => formatDimensionScore(score)}
        />
      ),
    },
    { title: '评语', dataIndex: 'comment', render: (comment: string) => comment || '—' },
  ]

  return (
    <Flex vertical gap={12}>
      <Flex gap={12} align="center" wrap>
        <Tag color={verdict.color} style={{ fontSize: 14, padding: '2px 10px' }}>
          {verdict.label}
        </Tag>
        <Typography.Text strong style={{ fontSize: 18 }}>
          {formatTotalScore(scorecard.score)}
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {scorecard.reviewer.label} · {formatDateTime(scorecard.reviewedAt)}
        </Typography.Text>
      </Flex>
      {scorecard.summary && (
        <Typography.Paragraph className="pre-wrap" style={{ margin: 0 }}>
          {scorecard.summary}
        </Typography.Paragraph>
      )}
      <Table
        rowKey="key"
        size="small"
        columns={dimensionColumns}
        dataSource={scorecard.dimensions}
        pagination={false}
      />
      <Typography.Text strong>问题（{scorecard.issues.length}）</Typography.Text>
      <Table
        rowKey={(_, index) => String(index)}
        size="small"
        columns={ISSUE_COLUMNS}
        dataSource={sortIssues(scorecard.issues)}
        pagination={false}
        locale={{ emptyText: '未发现问题' }}
      />
    </Flex>
  )
}
