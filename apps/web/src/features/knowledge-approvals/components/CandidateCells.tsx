/**
 * @file 入库候选列表单元格
 * @description 候选列表中的标题单元格（可用键盘打开详情的链接，悬浮显示完整标题，机器前缀作为次要信息另起一行）与双审结论单元格（一个结论 + 两方分数，有分歧时用浅色警示标签突出，悬浮显示判定原因）。
 */
import type { KnowledgeCandidate } from '@knowframe/shared'
import { Badge, Flex, Tag, Tooltip, Typography } from 'antd'
import { describeDualReview, splitCandidateTitle } from '../candidate-review'

export function CandidateTitleCell({
  candidate,
  onOpen,
}: {
  candidate: Pick<KnowledgeCandidate, 'id' | 'title'>
  onOpen: (id: string) => void
}): React.JSX.Element {
  const { meta, main } = splitCandidateTitle(candidate.title)
  const open = (): void => onOpen(candidate.id)
  return (
    <Flex vertical style={{ minWidth: 0 }}>
      <Tooltip title={candidate.title} placement="topLeft" mouseEnterDelay={0.4}>
        <Typography.Link
          role="button"
          tabIndex={0}
          ellipsis
          onClick={open}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              open()
            }
          }}
        >
          {main}
        </Typography.Link>
      </Tooltip>
      {meta && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis>
          {meta}
        </Typography.Text>
      )}
    </Flex>
  )
}

export function DualReviewCell({
  candidate,
}: {
  candidate: Pick<KnowledgeCandidate, 'assessment' | 'scorecard'>
}): React.JSX.Element {
  const review = describeDualReview(candidate)
  const content = (
    <Flex vertical align="flex-start" gap={2}>
      {review.tone === 'warning' ? (
        <Tag color="warning" style={{ marginInlineEnd: 0 }}>
          {review.label}
        </Tag>
      ) : (
        <Badge status={review.tone === 'success' ? 'success' : 'default'} text={review.label} />
      )}
      {review.scores && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {review.scores}
        </Typography.Text>
      )}
    </Flex>
  )
  if (review.reasons.length === 0) return content
  return (
    <Tooltip title={review.reasons.join('；')} placement="topLeft">
      {content}
    </Tooltip>
  )
}
