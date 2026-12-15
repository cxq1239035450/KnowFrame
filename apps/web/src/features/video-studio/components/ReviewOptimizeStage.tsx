/**
 * @file 审核与优化环节
 * @description 镜头制作第三步：上方是生成前审核（结论、分数、进行中的已用时），中间按素材、剧本、运镜分组处理建议并记录待处理、已处理或忽略，下方是素材拓展。素材建议可转为素材需求草稿追加到素材拓展编辑区（由用户核对后保存），转换成功的建议自动标为已处理。主按钮（重新审核或生成镜头）由页面操作栏提供，这里不重复。
 */
import { type VideoGeneration } from '@knowframe/shared'
import { App, Card, Flex } from 'antd'
import { useState } from 'react'
import { useMaterialNeeds } from '../api/material-needs.api'
import { isEditableNeed, isInFlightNeed, type MaterialNeedRow } from '../material-needs'
import { conversionSummary, suggestionsToNeedDrafts } from '../material-suggestions'
import {
  SuggestionStatus,
  type SuggestionTracking,
  suggestionKey,
} from '../review-suggestion-status'
import type { ScriptSuggestion } from '../script-review'
import { MaterialNeedsPanel } from './MaterialNeedsPanel'
import { ScriptReviewPanel } from './ScriptReviewPanel'

interface Props {
  generation: VideoGeneration
  current: boolean
  reviewing: boolean
  locked: boolean
  contentModified: boolean
  tracking: SuggestionTracking
  onReview: () => void
}

const NEEDS_ANCHOR = 'production-material-needs'

export function ReviewOptimizeStage({
  generation: g,
  current,
  reviewing,
  locked,
  contentModified,
  tracking,
  onReview,
}: Props): React.JSX.Element {
  const { message } = App.useApp()
  const needs = useMaterialNeeds(g.id)
  const [incoming, setIncoming] = useState<{ id: number; rows: MaterialNeedRow[] }>()

  const convert = (items: ScriptSuggestion[]): void => {
    const set = needs.data
    if (!set) return
    const editable = set.items.filter(isEditableNeed)
    const result = suggestionsToNeedDrafts(
      items,
      g.shots,
      editable.map(item => item.name),
      editable.length + set.items.filter(isInFlightNeed).length,
    )
    const summary = conversionSummary(result)
    if (!result.rows.length) {
      void message.warning(summary)
      return
    }
    setIncoming(previous => ({ id: (previous?.id ?? 0) + 1, rows: result.rows }))
    tracking.mark(result.converted.map(suggestionKey), SuggestionStatus.DONE)
    void message.success(summary)
    document.getElementById(NEEDS_ANCHOR)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <Flex vertical gap={12}>
      <Card size="small">
        <ScriptReviewPanel
          generation={g}
          production
          current={current}
          reviewing={reviewing}
          disabled={locked}
          onReview={onReview}
          revisionDisabledReason={
            contentModified ? '请先保存并审核，避免优化覆盖本次编辑。' : undefined
          }
          tracking={tracking}
          onConvert={convert}
          convertDisabledReason={needs.data ? undefined : '正在读取素材拓展清单'}
        />
      </Card>
      <div id={NEEDS_ANCHOR}>
        <MaterialNeedsPanel
          generation={g}
          locked={locked}
          draftModified={contentModified}
          incoming={incoming}
        />
      </div>
    </Flex>
  )
}
