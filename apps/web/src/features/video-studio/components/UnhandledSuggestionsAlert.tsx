/**
 * @file 生成确认中的审核建议提醒
 * @description 生成镜头确认窗口顶部的单条提醒：有待处理或已忽略的审核建议时列出简短清单（最多 5 条）；未传入处理状态时沿用“审核仍有修改建议”的通用提醒；都已处理时不显示。
 */
import { type Scorecard, ScorecardVerdict } from '@knowframe/shared'
import { Alert } from 'antd'
import type { OutstandingSuggestions } from '../review-suggestion-status'

const PREVIEW = 5

interface Props {
  review: Scorecard | null
  outstanding?: OutstandingSuggestions
}

export function UnhandledSuggestionsAlert({
  review,
  outstanding,
}: Props): React.JSX.Element | null {
  if (!outstanding) {
    return review && (review.verdict !== ScorecardVerdict.PASS || review.issues.length > 0) ? (
      <Alert type="warning" showIcon title="审核仍有修改建议，请确认已核对素材和分镜。" />
    ) : null
  }
  const items = [
    ...outstanding.pending.map(item => `待处理：${item.label}`),
    ...outstanding.ignored.map(item => `已忽略：${item.label}`),
  ]
  if (!items.length) return null
  return (
    <Alert
      type="warning"
      showIcon
      title={`有 ${items.length} 条审核建议未采纳，确认后仍按当前内容生成`}
      description={
        <ul style={{ margin: 0, paddingInlineStart: 18 }}>
          {items.slice(0, PREVIEW).map((text, index) => (
            <li key={index}>{text}</li>
          ))}
          {items.length > PREVIEW && <li>等共 {items.length} 条</li>}
        </ul>
      }
    />
  )
}
