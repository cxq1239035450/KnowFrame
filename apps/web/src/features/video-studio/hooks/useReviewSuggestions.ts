/**
 * @file 审核建议处理状态 hook
 * @description 整理当前任务最近一次完成的生成前审核建议，并按“任务 + 审核完成时间”在 localStorage 中读写每条建议的处理状态；切换到新一轮审核时清理同一任务旧轮次的记录。浏览器禁用存储时只在内存中保留。
 */
import { BotReviewStatus, type VideoGeneration } from '@knowframe/shared'
import { useState } from 'react'
import {
  outstandingSuggestions,
  parseSuggestionStatuses,
  type SuggestionStatus,
  type SuggestionStatusMap,
  suggestionStoragePrefix,
  suggestionStorageKey,
  type SuggestionTracking,
  updateSuggestionStatuses,
} from '../review-suggestion-status'
import { scriptSuggestions } from '../script-review'

function readStatuses(key: string | undefined): SuggestionStatusMap {
  if (!key) return {}
  try {
    return parseSuggestionStatuses(localStorage.getItem(key))
  } catch {
    return {}
  }
}

function writeStatuses(key: string, generationId: string, statuses: SuggestionStatusMap): void {
  try {
    const prefix = suggestionStoragePrefix(generationId)
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const stored = localStorage.key(i)
      if (stored?.startsWith(prefix) && stored !== key) localStorage.removeItem(stored)
    }
    if (Object.keys(statuses).length) localStorage.setItem(key, JSON.stringify(statuses))
    else localStorage.removeItem(key)
  } catch {
    // 存储不可用时状态只在本页保留
  }
}

export function useReviewSuggestions(g: VideoGeneration): SuggestionTracking {
  const { status, running, scorecard } = g.scriptReview
  const review = status === BotReviewStatus.COMPLETED && !running ? scorecard : null
  const key = review ? suggestionStorageKey(g.id, review.reviewedAt) : undefined
  const [state, setState] = useState(() => ({ key, statuses: readStatuses(key) }))
  let current = state
  if (state.key !== key) {
    current = { key, statuses: readStatuses(key) }
    setState(current)
  }
  const suggestions = review ? scriptSuggestions(review, g.shots) : []
  const mark = (keys: readonly string[], next: SuggestionStatus): void => {
    if (!current.key || !keys.length) return
    const statuses = updateSuggestionStatuses(current.statuses, keys, next)
    writeStatuses(current.key, g.id, statuses)
    setState({ key: current.key, statuses })
  }
  return {
    suggestions,
    statuses: current.statuses,
    outstanding: outstandingSuggestions(suggestions, current.statuses),
    mark,
  }
}
