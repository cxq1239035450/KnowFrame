/**
 * @file 入库候选列表
 * @description 分页展示入库候选：标题（打开详情）、来源、归属企业（没有归属的标为未归属，只能驳回）、双审结论（Agent 评估 + bot 校验合并）、状态与创建时间；筛选到单一状态时隐藏状态列。查看待审批或全部候选时可以勾选，只有待审批的候选可选。数据、分页与空列表内容由外层传入。
 */
import type { KnowledgeCandidate, KnowledgeCandidateSource } from '@knowframe/shared'
import { Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { ownerLabel, useProfileNames } from '@/lib/enterprise-profiles'
import { formatDateTime } from '@/lib/format'
import { CANDIDATE_SOURCE_META, canDecide } from '../candidate-status'
import { CandidateStatusTag } from './CandidateStatusTag'
import { CandidateTitleCell, DualReviewCell } from './CandidateCells'

interface CandidateTableProps {
  items: readonly KnowledgeCandidate[] | undefined
  total: number
  loading: boolean
  page: number
  pageSize: number
  showStatus: boolean
  selectable: boolean
  selectedIds: readonly string[]
  busy: boolean
  onPageChange: (page: number) => void
  onSelectionChange: (ids: string[]) => void
  onOpen: (id: string) => void
  emptyText?: React.ReactNode
}

function buildColumns(
  showStatus: boolean,
  onOpen: (id: string) => void,
  names: ReadonlyMap<string, string>,
): ColumnsType<KnowledgeCandidate> {
  return [
    {
      title: '标题',
      dataIndex: 'title',
      render: (_, item) => <CandidateTitleCell candidate={item} onOpen={onOpen} />,
    },
    {
      title: '来源',
      dataIndex: 'source',
      width: 120,
      render: (source: KnowledgeCandidateSource) => (
        <Tag style={{ marginInlineEnd: 0 }}>{CANDIDATE_SOURCE_META[source].label}</Tag>
      ),
    },
    {
      title: '归属企业',
      dataIndex: 'profileId',
      width: 130,
      render: (profileId: string | null) =>
        profileId ? (
          <Typography.Text ellipsis>{ownerLabel(profileId, names)}</Typography.Text>
        ) : (
          <Tag color="warning" style={{ marginInlineEnd: 0 }}>
            未归属
          </Tag>
        ),
    },
    {
      title: '双审结论',
      key: 'dual-review',
      width: 150,
      render: (_, item) => <DualReviewCell candidate={item} />,
    },
    ...(showStatus
      ? [
          {
            title: '状态',
            dataIndex: 'status',
            width: 130,
            render: (status: KnowledgeCandidate['status']) => (
              <CandidateStatusTag status={status} />
            ),
          },
        ]
      : []),
    { title: '创建时间', dataIndex: 'createdAt', width: 170, render: formatDateTime },
  ]
}

export function CandidateTable({
  items,
  total,
  loading,
  page,
  pageSize,
  showStatus,
  selectable,
  selectedIds,
  busy,
  onPageChange,
  onSelectionChange,
  onOpen,
  emptyText = '没有符合条件的入库候选',
}: CandidateTableProps): React.JSX.Element {
  const names = useProfileNames()
  return (
    <Table
      rowKey="id"
      scroll={{ x: showStatus ? 1010 : 880 }}
      size="middle"
      tableLayout="fixed"
      columns={buildColumns(showStatus, onOpen, names)}
      dataSource={items ? [...items] : undefined}
      loading={loading}
      rowSelection={
        selectable
          ? {
              selectedRowKeys: [...selectedIds],
              onChange: keys => onSelectionChange(keys.map(String)),
              getCheckboxProps: item => ({
                disabled: busy || !canDecide(item),
                'aria-label': `选择 ${item.title}`,
              }),
            }
          : undefined
      }
      pagination={{
        current: page,
        pageSize,
        total,
        onChange: onPageChange,
        showSizeChanger: false,
        hideOnSinglePage: true,
      }}
      locale={{ emptyText }}
    />
  )
}
