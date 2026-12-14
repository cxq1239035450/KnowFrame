/**
 * @file 入库审批工作区
 * @description 入库审批页的主体：当前企业的筛选栏（状态、来源）、勾选后出现的批量审批栏、候选列表与候选详情抽屉。持有分页与勾选状态，筛选或翻页时清空勾选；只能勾选当前页的待审批候选，列表刷新后已不是待审批的候选自动从勾选中去掉。抽屉中的“通过并看下一条”按当前页顺序找下一条待审批候选。待审批为空时提示已全部处理，主按钮进入知识库。
 */
import { ArrowRightOutlined } from '@ant-design/icons'
import { KnowledgeCandidateStatus } from '@knowframe/shared'
import { Alert, Button, Card, Empty, Flex } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router'
import { KNOWLEDGE_URL } from '@/lib/flow-links'
import { useWorkspace } from '@/lib/workspace-context'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeCandidates, useKnowledgeCandidateStats } from '../api/knowledge-approvals.api'
import { findNextCandidateId } from '../candidate-review'
import { ALL_STATUSES, buildCandidateQuery, canDecide } from '../candidate-status'
import type { ApprovalParams } from '../hooks/useApprovalParams'
import { CandidateBatchBar } from './CandidateBatchBar'
import { CandidateDrawer } from './CandidateDrawer'
import { CandidateTable } from './CandidateTable'
import { CandidateToolbar } from './CandidateToolbar'

const PAGE_SIZE = 20

export function ApprovalWorkspace({ params }: { params: ApprovalParams }): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const { data: stats } = useKnowledgeCandidateStats()
  const { status, source, candidateId } = params
  const {
    current: { id: profileId },
  } = useWorkspace()
  const { data, isFetching, error, refetch } = useKnowledgeCandidates(
    buildCandidateQuery({ page, pageSize: PAGE_SIZE, status, source, profileId }),
  )
  const items = data?.items
  const selected = (items ?? []).filter(item => selectedIds.includes(item.id) && canDecide(item))
  const selectable = status === KnowledgeCandidateStatus.PENDING || status === ALL_STATUSES

  const resetView = (): void => {
    setPage(1)
    setSelectedIds([])
  }

  return (
    <Card size="small">
      <Flex vertical gap={12}>
        <CandidateToolbar
          status={status}
          source={source}
          stats={stats}
          refreshing={isFetching && Boolean(data)}
          onStatusChange={value => {
            resetView()
            params.setStatus(value)
          }}
          onSourceChange={value => {
            resetView()
            params.setSource(value)
          }}
          onRefresh={() => void refetch()}
        />
        {error && <Alert type="error" showIcon title={`读取候选失败：${getErrorMessage(error)}`} />}
        {(selected.length > 0 || busy) && (
          <CandidateBatchBar
            candidates={selected}
            onBusyChange={setBusy}
            onDone={() => setSelectedIds([])}
            onClear={() => setSelectedIds([])}
          />
        )}
        <CandidateTable
          items={items}
          total={data?.total ?? 0}
          loading={isFetching && !data}
          page={page}
          pageSize={PAGE_SIZE}
          showStatus={status === ALL_STATUSES}
          selectable={selectable}
          selectedIds={selected.map(item => item.id)}
          busy={busy}
          onPageChange={value => {
            setPage(value)
            setSelectedIds([])
          }}
          onSelectionChange={setSelectedIds}
          onOpen={params.openCandidate}
          emptyText={
            status === KnowledgeCandidateStatus.PENDING ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="待审批的候选已全部处理">
                <Link to={KNOWLEDGE_URL}>
                  <Button type="primary">
                    去知识库 <ArrowRightOutlined />
                  </Button>
                </Link>
              </Empty>
            ) : undefined
          }
        />
      </Flex>
      <CandidateDrawer
        candidateId={candidateId}
        nextId={candidateId ? findNextCandidateId(items ?? [], candidateId) : undefined}
        onOpen={params.openCandidate}
        onClose={() => params.openCandidate(undefined)}
      />
    </Card>
  )
}
