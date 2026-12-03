/**
 * @file 审核记录
 * @description 按轮次展示历次审核结论、问题列表与意见，用于复盘返工过程。
 */
import { type Review, ReviewDecision } from '@knowframe/shared'
import { Card, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useTaskReviews } from '../api/tasks.api'

const COLUMNS: ColumnsType<Review> = [
  { title: '轮次', dataIndex: 'round', width: 80, render: (round: number) => `第 ${round + 1} 轮` },
  {
    title: '结论',
    dataIndex: 'decision',
    width: 100,
    render: (decision: ReviewDecision) =>
      decision === ReviewDecision.APPROVED ? <Tag color="success">通过</Tag> : <Tag color="error">打回</Tag>,
  },
  {
    title: '问题',
    dataIndex: 'issues',
    render: (issues: string[]) => (issues.length ? issues.map(issue => <Tag key={issue}>{issue}</Tag>) : '-'),
  },
  { title: '意见', dataIndex: 'comments', render: (comments: string) => comments || '-' },
  { title: '时间', dataIndex: 'createdAt', width: 180, render: formatDateTime },
]

export function ReviewHistory({ taskId }: { taskId: string }): React.JSX.Element {
  const { data, isLoading, error } = useTaskReviews(taskId)
  return (
    <Card title="审核记录" size="small">
      <Table
        rowKey="id"
        size="small"
        columns={COLUMNS}
        dataSource={data}
        loading={isLoading}
        pagination={false}
        locale={{ emptyText: error ? getErrorMessage(error) : '暂无审核记录' }}
      />
    </Card>
  )
}
