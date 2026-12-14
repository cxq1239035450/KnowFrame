/**
 * @file 页面提示优先级
 * @description 同一区域可能同时出现请求错误、任务失败、中断与进度提示，只展示优先级最高的一条，避免提示堆叠；纯函数，不含展示。
 */

/** 优先级从高到低：请求错误 > 任务失败 > 中断 > 进度 > 一般提醒 */
export const NOTICE_KINDS = ['error', 'failure', 'interrupted', 'progress', 'notice'] as const
export type NoticeKind = (typeof NOTICE_KINDS)[number]

export interface Notice {
  kind: NoticeKind
}

/** 允许直接传入 `text && {...}` 形式的条件表达式 */
export type NoticeCandidate<T extends Notice> = T | null | undefined | false | ''

/** 返回优先级最高的提示；同级时取先出现的；没有提示时返回 undefined */
export function pickNotice<T extends Notice>(
  candidates: readonly NoticeCandidate<T>[],
): T | undefined {
  let best: T | undefined
  for (const item of candidates) {
    if (!item) continue
    if (!best || NOTICE_KINDS.indexOf(item.kind) < NOTICE_KINDS.indexOf(best.kind)) best = item
  }
  return best
}

export function noticeAlertType(kind: NoticeKind): 'error' | 'warning' | 'info' {
  if (kind === 'error' || kind === 'failure') return 'error'
  return kind === 'progress' ? 'info' : 'warning'
}
