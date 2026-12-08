/**
 * @file 视频分析记录
 * @description 分页展示视频分析任务：标题、状态、时长、bot 结论与总分、入库审批入口与创建时间；有任务在分析或校验时自动刷新，点击行打开详情。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { VideoAnalysis } from '@knowframe/shared'
import { Alert, Button, Card, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { Link } from 'react-router'
import { ScorecardTag } from '@/components/ScorecardTag'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { analysisDisplayName, formatDuration } from '../analysis-status'
import { useVideoAnalyses } from '../api/video-analysis.api'
import { AnalysisStatusTag } from './AnalysisStatusTag'

const PAGE_SIZE = 10

const COLUMNS: ColumnsType<VideoAnalysis> = [
  {
    title: '标题',
    key: 'title',
    ellipsis: true,
    render: (_, item) => analysisDisplayName(item),
  },
  {
    title: '状态',
    key: 'status',
    width: 110,
    render: (_, item) => <AnalysisStatusTag analysis={item} />,
  },
  {
    title: '时长',
    dataIndex: 'durationSec',
    width: 80,
    render: (value: number | null) => formatDuration(value),
  },
  {
    title: 'bot 校验',
    key: 'review',
    width: 130,
    render: (_, item) => <ScorecardTag review={item.review} />,
  },
  {
    title: '入库审批',
    key: 'candidate',
    width: 100,
    render: (_, item) =>
      item.candidateId ? (
        <Link
          to={`/knowledge-approvals?status=all&candidate=${item.candidateId}`}
          onClick={event => event.stopPropagation()}
        >
          查看
        </Link>
      ) : (
        '—'
      ),
  },
  { title: '创建时间', dataIndex: 'createdAt', width: 170, render: formatDateTime },
]

interface AnalysisListProps {
  selectedId: string | undefined
  onOpen: (id: string) => void
}

export function AnalysisList({ selectedId, onOpen }: AnalysisListProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const { data, isFetching, error, refetch } = useVideoAnalyses({ page, pageSize: PAGE_SIZE })

  return (
    <Card
      title="分析记录"
      size="small"
      extra={
        <Button size="small" icon={<ReloadOutlined />} onClick={() => void refetch()}>
          刷新
        </Button>
      }
    >
      {error && (
        <Alert
          type="error"
          showIcon
          title={`读取分析记录失败：${getErrorMessage(error)}`}
          style={{ marginBottom: 12 }}
        />
      )}
      <Table
        rowKey="id"
        size="small"
        columns={COLUMNS}
        dataSource={data?.items}
        loading={isFetching && !data}
        rowClassName={item => (item.id === selectedId ? 'ant-table-row-selected' : '')}
        onRow={item => ({ onClick: () => onOpen(item.id), style: { cursor: 'pointer' } })}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
        locale={{ emptyText: '还没有分析记录，上传一个参考视频开始。' }}
      />
    </Card>
  )
}
