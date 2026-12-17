/**
 * @file 生成确认中的审核建议提醒
 * @description 生成镜头确认窗口顶部的紧凑提醒：仅 1 条未采纳建议时单行内联展示，多条建议时默认折叠为单行摘要并支持点击展开清单，避免撑高弹窗产生多余滚动条。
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
  if (items.length === 1) {
    return (
      <Alert
        type="warning"
        showIcon
        title={`有 1 条审核建议未采纳（${items[0]}），确认后仍按当前内容生成`}
      />
    )
  }
  return (
    <Alert
      type="warning"
      showIcon
      title={
        <details className="video-plan-suggestions">
          <summary>
            有 {items.length} 条审核建议未采纳，确认后仍按当前内容生成
            <span className="video-plan-suggestions__toggle">展开查看</span>
          </summary>
          <ul>
            {items.slice(0, PREVIEW).map((text, index) => (
              <li key={index}>{text}</li>
            ))}
            {items.length > PREVIEW && <li>等共 {items.length} 条</li>}
          </ul>
        </details>
      }
    />
  )
}
