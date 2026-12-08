/**
 * @file bot 校验紧凑标签
 * @description 在列表行内用一个标签展示 bot 校验结论与总分，未完成时展示当前校验状态。
 */
import { SyncOutlined } from '@ant-design/icons'
import type { BotReview } from '@knowframe/shared'
import { Tag } from 'antd'
import { describeReviewCompact } from './scorecard'

export function ScorecardTag({ review }: { review: BotReview }): React.JSX.Element {
  const { label, color, score } = describeReviewCompact(review)
  return (
    <Tag color={color} icon={color === 'processing' ? <SyncOutlined spin /> : undefined}>
      {score === null ? label : `${label} · ${score}`}
    </Tag>
  )
}
