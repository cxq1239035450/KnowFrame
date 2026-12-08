/**
 * @file bot 校验评分表卡片
 * @description 展示业务对象上的 bot 校验状态：排队或执行中、失败（可通过 onRetry 重新校验）、已完成（评分表详情）；compact 模式只显示结论与总分，用于列表行。
 */
import { ReloadOutlined } from '@ant-design/icons'
import { type BotReview, SCORECARD_SUBJECT_LABELS, type ScorecardSubject } from '@knowframe/shared'
import { Alert, Button, Card, Flex, Spin, Typography } from 'antd'
import { getBotReviewView } from './scorecard'
import { ScorecardDetails } from './ScorecardDetails'
import { ScorecardTag } from './ScorecardTag'

interface ScorecardCardProps {
  review: BotReview
  /** 校验对象，用于标题；未提供时标题为“bot 校验” */
  subject?: ScorecardSubject
  title?: string
  onRetry?: () => void
  retrying?: boolean
  compact?: boolean
}

function resolveTitle(subject: ScorecardSubject | undefined, title: string | undefined): string {
  if (title) return title
  return subject ? `bot 校验 · ${SCORECARD_SUBJECT_LABELS[subject]}` : 'bot 校验'
}

export function ScorecardCard({
  review,
  subject,
  title,
  onRetry,
  retrying = false,
  compact = false,
}: ScorecardCardProps): React.JSX.Element {
  if (compact) return <ScorecardTag review={review} />

  const view = getBotReviewView(review)
  const retryButton = onRetry && view !== 'waiting' && (
    <Button size="small" icon={<ReloadOutlined />} loading={retrying} onClick={onRetry}>
      重新校验
    </Button>
  )

  return (
    <Card size="small" title={resolveTitle(subject, title)} extra={retryButton || undefined}>
      {view === 'waiting' && (
        <Flex gap={8} align="center">
          <Spin size="small" />
          <Typography.Text type="secondary">
            bot 校验中…
            {review.scorecard ? `（${review.scorecard.reviewer.label}）` : ''}
          </Typography.Text>
        </Flex>
      )}
      {view === 'failed' && (
        <Alert type="error" showIcon title={`bot 校验失败：${review.error ?? '未知错误'}`} />
      )}
      {view === 'completed' && review.scorecard && (
        <ScorecardDetails scorecard={review.scorecard} />
      )}
    </Card>
  )
}
