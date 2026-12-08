/**
 * @file 入库候选状态标签
 * @description 展示候选的审批状态；Agent 评估中显示旋转图标。
 */
import { SyncOutlined } from '@ant-design/icons'
import type { KnowledgeCandidateStatus } from '@knowframe/shared'
import { Tag } from 'antd'
import { CANDIDATE_STATUS_META } from '../candidate-status'

export function CandidateStatusTag({
  status,
}: {
  status: KnowledgeCandidateStatus
}): React.JSX.Element {
  const { label, color } = CANDIDATE_STATUS_META[status]
  return (
    <Tag color={color} icon={status === 'assessing' ? <SyncOutlined spin /> : undefined}>
      {label}
    </Tag>
  )
}
