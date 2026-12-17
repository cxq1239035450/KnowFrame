/**
 * @file 审核与优化环节
 * @description 镜头制作第四步：审核结论不再对应当前内容时在顶部列出过期原因并提供重新审核入口；下方是生成前审核（结论、分数、进行中的已用时），按素材、剧本、运镜分组处理建议并记录待处理、已处理或忽略。素材建议可转为素材需求草稿，交给上一步“素材拓展”的编辑区（由用户核对后保存），转换成功的建议自动标为已处理。最下方展示本企业审核经验的整理进度并可手动整理。主按钮（重新审核或生成镜头）由页面操作栏提供，这里不重复。
 */
import { type VideoGeneration } from '@knowframe/shared'
import { App, Card, Flex } from 'antd'
import { useMaterialNeeds } from '../api/material-needs.api'
import { isEditableNeed, isInFlightNeed, type MaterialNeedRow } from '../material-needs'
import { conversionSummary, suggestionsToNeedDrafts } from '../material-suggestions'
import {
  SuggestionStatus,
  type SuggestionTracking,
  suggestionKey,
} from '../review-suggestion-status'
import type { ScriptSuggestion } from '../script-review'
import { ReviewLessonsCard } from './ReviewLessonsCard'
import { ReviewStaleAlert } from './ReviewStaleAlert'
import { ScriptReviewPanel } from './ScriptReviewPanel'

interface Props {
  generation: VideoGeneration
  current: boolean
  reviewing: boolean
  locked: boolean
  contentModified: boolean
  tracking: SuggestionTracking
  /** 审核已过期的原因，为空时不提示 */
  staleReasons?: readonly string[]
  onReview?: () => void
  /** 重新审核不可用的原因 */
  reviewBlock?: string
  /** 素材建议转换出的需求草稿，交给素材拓展编辑区 */
  onConvertedNeeds?: (rows: MaterialNeedRow[]) => void
}

export function ReviewOptimizeStage({
  generation: g,
  current,
  reviewing,
  locked,
  contentModified,
  tracking,
  staleReasons = [],
  onReview,
  reviewBlock,
  onConvertedNeeds,
}: Props): React.JSX.Element {
  const { message } = App.useApp()
  const needs = useMaterialNeeds(g.id)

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
    onConvertedNeeds?.(result.rows)
    tracking.mark(result.converted.map(suggestionKey), SuggestionStatus.DONE)
    void message.success(summary)
  }

  return (
    <Flex vertical gap={12}>
      {!reviewing && (
        <ReviewStaleAlert
          reasons={staleReasons}
          onReview={onReview}
          blockedReason={locked ? '任务执行或审核中，请稍候' : reviewBlock}
        />
      )}
      <Card size="small">
        <ScriptReviewPanel
          generation={g}
          current={current}
          reviewing={reviewing}
          disabled={locked}
          revisionDisabledReason={
            contentModified ? '请先保存并审核，避免优化覆盖本次编辑。' : undefined
          }
          tracking={tracking}
          onConvert={onConvertedNeeds ? convert : undefined}
          convertDisabledReason={needs.data ? undefined : '正在读取素材拓展清单'}
        />
      </Card>
      <ReviewLessonsCard />
    </Flex>
  )
}
