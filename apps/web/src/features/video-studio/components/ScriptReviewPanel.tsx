/**
 * @file 视频脚本与生成前审核面板
 * @description 展示初审和生成前审核：结论、分数、审核中的已用时与可能卡住的提示，保留定向优化前的建议并提示用户按当前内容重新审核。生成前审核传入建议处理状态与素材需求转换，供“审核与优化”环节逐条处理。
 */
import {
  BotReviewStatus,
  type Scorecard,
  type VideoGeneration,
  VideoRevisionTarget,
} from '@knowframe/shared'
import { Alert, Button, Flex, Tag, Typography } from 'antd'
import { VERDICT_META } from '@/components/scorecard'
import { ReviewRunningStatus } from './ReviewRunningStatus'
import { ReviewSuggestionList, type ReviewSuggestionListProps } from './ReviewSuggestionList'

interface ScriptReviewPanelProps {
  generation: VideoGeneration
  disabled: boolean
  onReview: () => void
  reviewing: boolean
  production?: boolean
  current?: boolean
  reviewDisabledReason?: string
  revisionDisabledReason?: string
  tracking?: ReviewSuggestionListProps['tracking']
  onConvert?: ReviewSuggestionListProps['onConvert']
  convertDisabledReason?: string
}

function ReviewDetails({ review }: { review: Scorecard }): React.JSX.Element {
  return (
    <details>
      <summary style={{ cursor: 'pointer' }}>查看分析依据</summary>
      {review.dimensions.map(item => (
        <Typography.Paragraph key={item.key} style={{ margin: '6px 0' }}>
          <Typography.Text strong>{item.label}</Typography.Text> {item.comment || '暂无分析'}
        </Typography.Paragraph>
      ))}
    </details>
  )
}

export function ScriptReviewPanel(props: ScriptReviewPanelProps): React.JSX.Element {
  const { id, scriptReview, attempt } = props.generation
  return <ReviewContent key={`${id}/${attempt}/${scriptReview.updatedAt}`} {...props} />
}

function ReviewContent({
  generation,
  disabled,
  onReview,
  reviewing,
  production,
  current,
  reviewDisabledReason,
  revisionDisabledReason,
  tracking,
  onConvert,
  convertDisabledReason,
}: ScriptReviewPanelProps): React.JSX.Element {
  const { status, running, scorecard, error, updatedAt } = generation.scriptReview
  const busy = reviewing || running
  const review = status === BotReviewStatus.COMPLETED && !busy ? scorecard : null
  const stale = Boolean(generation.revisedTarget) || (production && !current)
  const reviewed = !stale && (production ? current : generation.productionReviewCurrent)

  return (
    <Flex
      id={production ? 'production-review' : undefined}
      vertical
      gap={10}
      style={{ overflowWrap: 'anywhere' }}
    >
      <Flex align="center" justify="space-between" wrap gap={8}>
        <Flex align="center" gap={8}>
          <Typography.Text strong>
            {production || reviewed ? '生成前审核' : '脚本初审'}
          </Typography.Text>
          {review && !stale && (
            <Tag color={VERDICT_META[review.verdict].color}>
              {VERDICT_META[review.verdict].label}
            </Tag>
          )}
          {review && production && (
            <Typography.Text type="secondary">{review.score} 分</Typography.Text>
          )}
        </Flex>
        {!busy && !production && !reviewed && (
          <Button
            disabled={disabled || Boolean(reviewDisabledReason)}
            onClick={onReview}
            type={stale ? 'primary' : 'default'}
          >
            {review ? '重新初审脚本' : '提交脚本初审'}
          </Button>
        )}
      </Flex>
      {busy ? (
        <ReviewRunningStatus
          since={generation.scriptReviewStartedAt ?? updatedAt}
          running={running}
        />
      ) : (
        <>
          {status === BotReviewStatus.FAILED ? (
            <Alert
              showIcon
              type="error"
              title="审核失败"
              description={error || '请重新提交审核。'}
            />
          ) : generation.revisedTarget ? (
            <Typography.Text type="secondary">
              {generation.revisedTarget === VideoRevisionTarget.CAMERA ? '运镜' : '剧本'}已优化。
              可继续处理上次审核的其他建议，完成后请
              {production ? '点击“重新审核”' : '在生成视频页重新审核'}。
            </Typography.Text>
          ) : stale ? (
            <Typography.Text type="secondary">
              {review && '下方意见仅供参考。'}生成前请保存当前脚本，连同素材和运镜一起审核。
            </Typography.Text>
          ) : !review ? (
            <Typography.Text type="secondary">暂无审核结果，可重新提交审核。</Typography.Text>
          ) : null}
          {reviewDisabledReason && (
            <Typography.Text type="secondary">{reviewDisabledReason}</Typography.Text>
          )}
          {review && (
            <>
              {review.summary && (
                <Typography.Paragraph
                  style={{ margin: 0 }}
                  ellipsis={{
                    rows: 2,
                    expandable: 'collapsible',
                    symbol: expanded => (expanded ? '收起' : '展开摘要'),
                  }}
                >
                  {review.summary}
                </Typography.Paragraph>
              )}
              <ReviewDetails review={review} />
            </>
          )}
          <ReviewSuggestionList
            generation={generation}
            review={review}
            disabled={disabled}
            revisionDisabledReason={revisionDisabledReason}
            tracking={tracking}
            onConvert={onConvert}
            convertDisabledReason={convertDisabledReason}
          />
        </>
      )}
    </Flex>
  )
}
