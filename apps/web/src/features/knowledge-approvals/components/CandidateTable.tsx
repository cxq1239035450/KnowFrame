/**
 * @file 入库候选列表
 * @description 按状态（默认待审批）与来源筛选、分页展示入库候选：标题、来源、Agent 建议与分数、bot 结论与总分、状态与创建时间；有候选在评估中时自动刷新。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { KnowledgeCandidate, KnowledgeCandidateSource } from '@knowframe/shared'
import { Alert, Button, Flex, Segmented, Select, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { toCompletedReview } from '@/components/scorecard'
import { ScorecardTag } from '@/components/ScorecardTag'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeCandidates, useKnowledgeCandidateStats } from '../api/knowledge-approvals.api'
import {
  buildCandidateQuery,
  buildStatusFilterOptions,
  CANDIDATE_SOURCE_META,
  CANDIDATE_SOURCE_OPTIONS,
  type CandidateStatusFilter,
  RECOMMENDATION_META,
} from '../candidate-status'
import { CandidateStatusTag } from './CandidateStatusTag'

const PAGE_SIZE = 20

interface CandidateTableProps {
  status: CandidateStatusFilter
  source: KnowledgeCandidateSource | undefined
  selectedId: string | undefined
  onStatusChange: (status: CandidateStatusFilter) => void
  onSourceChange: (source: KnowledgeCandidateSource | undefined) => void
  onOpen: (id: string) => void
}

const COLUMNS: ColumnsType<KnowledgeCandidate> = [
  { title: '标题', dataIndex: 'title', ellipsis: true },
  {
    title: '来源',
    dataIndex: 'source',
    width: 100,
    render: (source: KnowledgeCandidateSource) => (
      <Tag color={CANDIDATE_SOURCE_META[source].color}>{CANDIDATE_SOURCE_META[source].label}</Tag>
    ),
  },
  {
    title: 'Agent 评估',
    key: 'assessment',
    width: 150,
    render: (_, item) => {
      if (!item.assessment) return '—'
      const meta = RECOMMENDATION_META[item.assessment.recommendation]
      return <Tag color={meta.color}>{`${meta.label} · ${item.assessment.score}`}</Tag>
    },
  },
  {
    title: 'bot 校验',
    key: 'scorecard',
    width: 130,
    render: (_, item) =>
      item.scorecard ? <ScorecardTag review={toCompletedReview(item.scorecard)} /> : '—',
  },
  {
    title: '状态',
    dataIndex: 'status',
    width: 130,
    render: (status: KnowledgeCandidate['status']) => <CandidateStatusTag status={status} />,
  },
  { title: '创建时间', dataIndex: 'createdAt', width: 170, render: formatDateTime },
]

export function CandidateTable({
  status,
  source,
  selectedId,
  onStatusChange,
  onSourceChange,
  onOpen,
}: CandidateTableProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const { data: stats } = useKnowledgeCandidateStats()
  const { data, isFetching, error, refetch } = useKnowledgeCandidates(
    buildCandidateQuery({ page, pageSize: PAGE_SIZE, status, source }),
  )

  return (
    <Flex vertical gap={12}>
      <Flex gap={12} align="center" wrap>
        <Segmented<CandidateStatusFilter>
          value={status}
          options={buildStatusFilterOptions(stats)}
          onChange={value => {
            setPage(1)
            onStatusChange(value)
          }}
        />
        <Select
          allowClear
          placeholder="全部来源"
          style={{ width: 140 }}
          options={CANDIDATE_SOURCE_OPTIONS}
          value={source}
          onChange={value => {
            setPage(1)
            onSourceChange(value)
          }}
        />
        <Button icon={<ReloadOutlined />} onClick={() => void refetch()}>
          刷新
        </Button>
      </Flex>
      {error && <Alert type="error" showIcon title={`读取候选失败：${getErrorMessage(error)}`} />}
      <Table
        rowKey="id"
        size="middle"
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
        locale={{ emptyText: '没有符合条件的入库候选' }}
      />
    </Flex>
  )
}
