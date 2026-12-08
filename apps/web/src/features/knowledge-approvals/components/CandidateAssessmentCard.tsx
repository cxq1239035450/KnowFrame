/**
 * @file Agent 入库评估
 * @description 展示 Agent 对候选的入库建议、价值分数、理由与建议标题；评估中显示等待，评估失败或卡住时可以重新评估。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { KnowledgeCandidate } from '@knowframe/shared'
import { Alert, Button, Card, Flex, Spin, Tag, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { canRetryAssessment, isCandidateAssessing, RECOMMENDATION_META } from '../candidate-status'
import { useNow } from '../hooks/useNow'

const STUCK_CHECK_INTERVAL_MS = 15_000

interface CandidateAssessmentCardProps {
  candidate: KnowledgeCandidate
  retrying: boolean
  onRetry: () => void
}

export function CandidateAssessmentCard({
  candidate,
  retrying,
  onRetry,
}: CandidateAssessmentCardProps): React.JSX.Element {
  const { assessment, assessError } = candidate
  const now = useNow(isCandidateAssessing(candidate), STUCK_CHECK_INTERVAL_MS)
  const retryable = canRetryAssessment(candidate, now)

  return (
    <Card
      size="small"
      title="Agent 入库评估"
      extra={
        retryable && (
          <Button size="small" icon={<ReloadOutlined />} loading={retrying} onClick={onRetry}>
            重新评估
          </Button>
        )
      }
    >
      <Flex vertical gap={8}>
        {isCandidateAssessing(candidate) && (
          <Flex gap={8} align="center">
            <Spin size="small" />
            <Typography.Text type="secondary">Agent 评估中…</Typography.Text>
          </Flex>
        )}
        {assessError && <Alert type="error" showIcon title={`评估失败：${assessError}`} />}
        {assessment && (
          <>
            <Flex gap={12} align="center" wrap>
              <Tag color={RECOMMENDATION_META[assessment.recommendation].color}>
                {RECOMMENDATION_META[assessment.recommendation].label}
              </Tag>
              <Typography.Text strong>入库价值 {assessment.score}/100</Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {assessment.engine} · {formatDateTime(assessment.assessedAt)}
              </Typography.Text>
            </Flex>
            {assessment.suggestedTitle && (
              <Typography.Text>建议标题：{assessment.suggestedTitle}</Typography.Text>
            )}
            <ul style={{ margin: 0, paddingInlineStart: 20 }}>
              {assessment.reasons.map(reason => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </>
        )}
        {!assessment && !assessError && !isCandidateAssessing(candidate) && (
          <Typography.Text type="secondary">暂无评估结果</Typography.Text>
        )}
      </Flex>
    </Card>
  )
}
