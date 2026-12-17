/**
 * @file 审核建议处理状态
 * @description 生成前审核建议的“待处理 / 已处理 / 忽略”状态：以建议自带的键（与服务端一致）读写状态，按审核完成时间区分轮次，统计仍待处理与已忽略的建议。状态保存在服务端，只记录用户判断，不改变审核与生成的门槛；忽略的问题在整理审核经验时视为误报。纯函数，读写由 hook 负责。
 */
import { VideoReviewSuggestionStatus } from '@knowframe/shared'
import type { ScriptSuggestion } from './script-review'

export const SuggestionStatus = VideoReviewSuggestionStatus
export type SuggestionStatus = VideoReviewSuggestionStatus

export const SUGGESTION_STATUS_META: Record<SuggestionStatus, { label: string; color: string }> = {
  [SuggestionStatus.PENDING]: { label: '待处理', color: 'processing' },
  [SuggestionStatus.DONE]: { label: '已处理', color: 'success' },
  [SuggestionStatus.IGNORED]: { label: '忽略', color: 'default' },
}

/** 只保存非默认状态；未记录的建议视为待处理 */
export type SuggestionStatusMap = Readonly<
  Record<string, typeof SuggestionStatus.DONE | typeof SuggestionStatus.IGNORED>
>

export const EMPTY_SUGGESTION_STATUSES: SuggestionStatusMap = {}

export function suggestionKey(item: Pick<ScriptSuggestion, 'key'>): string {
  return item.key
}

export function updateSuggestionStatuses(
  statuses: SuggestionStatusMap,
  keys: readonly string[],
  status: SuggestionStatus,
): SuggestionStatusMap {
  const next: Record<string, typeof SuggestionStatus.DONE | typeof SuggestionStatus.IGNORED> = {
    ...statuses,
  }
  for (const key of keys) {
    if (status === SuggestionStatus.PENDING) delete next[key]
    else next[key] = status
  }
  return next
}

export function suggestionStatusOf(
  statuses: SuggestionStatusMap,
  item: Pick<ScriptSuggestion, 'key'>,
): SuggestionStatus {
  return statuses[suggestionKey(item)] ?? SuggestionStatus.PENDING
}

export interface OutstandingSuggestions {
  pending: ScriptSuggestion[]
  ignored: ScriptSuggestion[]
}

export function outstandingSuggestions(
  suggestions: readonly ScriptSuggestion[],
  statuses: SuggestionStatusMap,
): OutstandingSuggestions {
  const pending: ScriptSuggestion[] = []
  const ignored: ScriptSuggestion[] = []
  for (const item of suggestions) {
    const status = suggestionStatusOf(statuses, item)
    if (status === SuggestionStatus.PENDING) pending.push(item)
    else if (status === SuggestionStatus.IGNORED) ignored.push(item)
  }
  return { pending, ignored }
}

/** 页面与弹窗共用的状态读写入口 */
export interface SuggestionTracking {
  suggestions: ScriptSuggestion[]
  statuses: SuggestionStatusMap
  outstanding: OutstandingSuggestions
  mark: (keys: readonly string[], status: SuggestionStatus) => void
}
