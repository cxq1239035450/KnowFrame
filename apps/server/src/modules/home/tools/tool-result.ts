/**
 * @file 首页对话工具结果裁剪
 * @description 把业务服务返回的结构裁剪成适合放进模型上下文的 JSON（纯函数）：长文本截断、长数组只保留前几项、过深的嵌套折叠，序列化后整体不超过上限（查看草稿等工具可以给出更宽的上限）；并提供列表结果的统一摘要文案。
 */
import type { PageResult } from '@knowframe/shared'
import { ASSISTANT_TOOL_RESULT_MAX_CHARS } from '../home.constants'

const MAX_STRING_CHARS = 300
const MAX_ARRAY_ITEMS = 10
const MAX_DEPTH = 5

export interface CompactLimits {
  maxChars: number
  maxStringChars: number
  maxArrayItems: number
}

const DEFAULT_LIMITS: CompactLimits = {
  maxChars: ASSISTANT_TOOL_RESULT_MAX_CHARS,
  maxStringChars: MAX_STRING_CHARS,
  maxArrayItems: MAX_ARRAY_ITEMS,
}

const truncate = (text: string, max: number): string => {
  const chars = Array.from(text)
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text
}

export function compactForModel(
  value: unknown,
  depth = 0,
  limits: Omit<CompactLimits, 'maxChars'> = DEFAULT_LIMITS,
): unknown {
  if (typeof value === 'string') return truncate(value, limits.maxStringChars)
  if (value === null || typeof value !== 'object') return value
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? `[${value.length} 项]` : '{…}'
  if (Array.isArray(value)) {
    const items = value
      .slice(0, limits.maxArrayItems)
      .map(item => compactForModel(item, depth + 1, limits))
    return value.length > limits.maxArrayItems
      ? [...items, `…另有 ${value.length - limits.maxArrayItems} 项`]
      : items
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== null && item !== undefined)
    .map(([key, item]) => [key, compactForModel(item, depth + 1, limits)])
  return Object.fromEntries(entries)
}

/** 序列化为不超过上限的 JSON 文本；超出时截断并注明。budget 中未给出的项使用默认上限 */
export function serializeToolResult(value: unknown, budget: Partial<CompactLimits> = {}): string {
  const limits = { ...DEFAULT_LIMITS, ...budget }
  const text = JSON.stringify(compactForModel(value, 0, limits)) ?? 'null'
  return text.length > limits.maxChars
    ? `${text.slice(0, limits.maxChars)}…（结果过长已截断）`
    : text
}

export function pageSummary(label: string, page: PageResult<unknown>): string {
  return `${label}共 ${page.total} 条，本次返回 ${page.items.length} 条`
}
