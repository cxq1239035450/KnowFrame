/**
 * @file 审核建议处理状态
 * @description 生成前审核建议的“待处理 / 已处理 / 忽略”状态：按建议分组、标题和正文生成稳定键，按任务与审核时间（每轮审核一份）序列化到浏览器本地存储，读取时校验并丢弃损坏内容，统计仍待处理与已忽略的建议。只在本机记录，不提交服务端，也不改变审核与生成的门槛。纯函数，存储读写由 hook 负责。
 */
import { z } from 'zod'
import type { ScriptSuggestion } from './script-review'

export const SuggestionStatus = {
  PENDING: 'pending',
  DONE: 'done',
  IGNORED: 'ignored',
} as const
export type SuggestionStatus = (typeof SuggestionStatus)[keyof typeof SuggestionStatus]

export const SUGGESTION_STATUS_META: Record<SuggestionStatus, { label: string; color: string }> = {
  [SuggestionStatus.PENDING]: { label: '待处理', color: 'processing' },
  [SuggestionStatus.DONE]: { label: '已处理', color: 'success' },
  [SuggestionStatus.IGNORED]: { label: '忽略', color: 'default' },
}

/** 只保存非默认状态；未记录的建议视为待处理 */
export type SuggestionStatusMap = Readonly<Record<string, SuggestionStatus>>

const StoredSchema = z.record(z.string(), z.enum([SuggestionStatus.DONE, SuggestionStatus.IGNORED]))

const STORAGE_PREFIX = 'knowframe.review-suggestions:'

/** FNV-1a：只用于区分同一轮审核内的建议，不需要抗碰撞 */
function hashText(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

export function suggestionKey(item: Pick<ScriptSuggestion, 'group' | 'label' | 'detail'>): string {
  return `${item.group}:${hashText(`${item.label}\n${item.detail}`)}`
}

export function suggestionStoragePrefix(generationId: string): string {
  return `${STORAGE_PREFIX}${generationId}:`
}

/** 每轮审核（审核完成时间）单独一份，重新审核后的新建议从待处理开始 */
export function suggestionStorageKey(generationId: string, reviewedAt: string): string {
  return `${suggestionStoragePrefix(generationId)}${reviewedAt}`
}

export function parseSuggestionStatuses(raw: string | null): SuggestionStatusMap {
  if (!raw) return {}
  try {
    const parsed = StoredSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : {}
  } catch {
    return {}
  }
}

export function updateSuggestionStatuses(
  statuses: SuggestionStatusMap,
  keys: readonly string[],
  status: SuggestionStatus,
): SuggestionStatusMap {
  const next: Record<string, SuggestionStatus> = { ...statuses }
  for (const key of keys) {
    if (status === SuggestionStatus.PENDING) delete next[key]
    else next[key] = status
  }
  return next
}

export function suggestionStatusOf(
  statuses: SuggestionStatusMap,
  item: Pick<ScriptSuggestion, 'group' | 'label' | 'detail'>,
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
