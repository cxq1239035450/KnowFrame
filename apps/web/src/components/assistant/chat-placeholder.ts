/**
 * @file 对话输入框参数占位
 * @description 对话模板中的【…】是待填写的参数：按顺序查找参数位置、判断是否还有待填参数，供输入框按 Tab 跳到下一处。
 */

export interface TextRange {
  start: number
  end: number
}

/** 从 from 开始找下一个【…】参数，没有时返回 undefined */
export function nextPlaceholderRange(text: string, from = 0): TextRange | undefined {
  const start = text.indexOf('【', from)
  if (start < 0) return undefined
  const close = text.indexOf('】', start + 1)
  return close < 0 ? undefined : { start, end: close + 1 }
}

export function hasPlaceholder(text: string): boolean {
  return nextPlaceholderRange(text) !== undefined
}
