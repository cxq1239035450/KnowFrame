/**
 * @file 审核建议处理状态 hook
 * @description 整理当前任务最近一次完成的生成前审核建议，读取任务详情中与这一轮审核一致的处理标记；标记时整体提交到服务端，详情缓存先行更新，保存失败时由接口 hook 回滚并提示。
 */
import { App } from 'antd'
import { BotReviewStatus, type VideoGeneration } from '@knowframe/shared'
import { getErrorMessage } from '@/lib/request'
import { useUpdateReviewSuggestions } from '../api/video-studio.api'
import {
  EMPTY_SUGGESTION_STATUSES,
  outstandingSuggestions,
  type SuggestionStatus,
  type SuggestionTracking,
  updateSuggestionStatuses,
} from '../review-suggestion-status'
import { scriptSuggestions } from '../script-review'

export function useReviewSuggestions(g: VideoGeneration): SuggestionTracking {
  const { message } = App.useApp()
  const update = useUpdateReviewSuggestions()
  const { status, running, scorecard } = g.scriptReview
  const review = status === BotReviewStatus.COMPLETED && !running ? scorecard : null
  const saved = g.scriptReviewSuggestions
  const statuses =
    review && saved?.reviewedAt === review.reviewedAt ? saved.statuses : EMPTY_SUGGESTION_STATUSES
  const suggestions = review ? scriptSuggestions(review, g.shots) : []
  const mark = (keys: readonly string[], next: SuggestionStatus): void => {
    if (!review || !keys.length) return
    update.mutate(
      {
        id: g.id,
        body: {
          reviewedAt: review.reviewedAt,
          statuses: updateSuggestionStatuses(statuses, keys, next),
        },
      },
      { onError: error => void message.error(`标记失败：${getErrorMessage(error)}`) },
    )
  }
  return {
    suggestions,
    statuses,
    outstanding: outstandingSuggestions(suggestions, statuses),
    mark,
  }
}
