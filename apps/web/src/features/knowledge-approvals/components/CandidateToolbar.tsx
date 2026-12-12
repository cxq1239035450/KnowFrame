/**
 * @file 入库候选筛选栏
 * @description 候选列表上方的状态筛选（带各状态数量，临时状态为 0 时隐藏）、来源筛选与刷新按钮；只负责收集筛选条件。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { KnowledgeCandidateSource, KnowledgeCandidateStats } from '@knowframe/shared'
import { Button, Flex, Segmented, Select } from 'antd'
import {
  buildStatusFilterOptions,
  CANDIDATE_SOURCE_OPTIONS,
  type CandidateStatusFilter,
} from '../candidate-status'

interface CandidateToolbarProps {
  status: CandidateStatusFilter
  source: KnowledgeCandidateSource | undefined
  stats: KnowledgeCandidateStats | undefined
  refreshing: boolean
  onStatusChange: (status: CandidateStatusFilter) => void
  onSourceChange: (source: KnowledgeCandidateSource | undefined) => void
  onRefresh: () => void
}

export function CandidateToolbar({
  status,
  source,
  stats,
  refreshing,
  onStatusChange,
  onSourceChange,
  onRefresh,
}: CandidateToolbarProps): React.JSX.Element {
  return (
    <Flex gap={12} align="center" wrap>
      <div style={{ maxWidth: '100%', overflowX: 'auto' }}>
        <Segmented<CandidateStatusFilter>
          aria-label="按状态筛选"
          value={status}
          options={buildStatusFilterOptions(stats, status)}
          onChange={onStatusChange}
        />
      </div>
      <Select
        allowClear
        aria-label="按来源筛选"
        placeholder="全部来源"
        style={{ width: 140 }}
        options={CANDIDATE_SOURCE_OPTIONS}
        value={source}
        onChange={onSourceChange}
      />
      <Button icon={<ReloadOutlined />} loading={refreshing} onClick={onRefresh}>
        刷新
      </Button>
    </Flex>
  )
}
