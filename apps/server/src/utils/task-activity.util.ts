/**
 * @file 后台任务动态工具
 * @description 各业务模块把运行中与最近结束的任务记录转换为通知铃铛的任务动态时共用的纯函数：时间转 ISO、截取说明文字、按 key 去重后拆分为运行中与已结束两个列表并排序截取。
 */
import {
  type AppSection,
  type TaskActivity,
  type TaskActivityGroup,
  type TaskActivityKind,
  TaskActivityState,
} from '@knowframe/shared'

export interface TaskActivityInput {
  key: string
  kind: TaskActivityKind
  state: TaskActivityState
  section: AppSection
  targetId: string
  title: string
  description: string | null
  startedAt: Date
  updatedAt: Date
}

export function toTaskActivity(input: TaskActivityInput): TaskActivity {
  return {
    ...input,
    startedAt: input.startedAt.toISOString(),
    updatedAt: input.updatedAt.toISOString(),
  }
}

/** 压缩空白后按字符（不拆开代理对）截取，超出部分以省略号结尾 */
export function excerpt(text: string, maxChars: number): string {
  const chars = Array.from(text.trim().replace(/\s+/g, ' '))
  return chars.length > maxChars ? `${chars.slice(0, maxChars).join('')}…` : chars.join('')
}

const byTimeDesc =
  (field: 'startedAt' | 'updatedAt') =>
  (a: TaskActivity, b: TaskActivity): number =>
    Date.parse(b[field]) - Date.parse(a[field]) || a.key.localeCompare(b.key)

/** 同一 key 只保留第一次出现的那条；运行中按开始时间倒序，已结束按结束时间倒序，各取 limit 条 */
export function groupTaskActivities(
  items: readonly TaskActivity[],
  limit: number,
): TaskActivityGroup {
  const seen = new Set<string>()
  const unique = items.filter(item => !seen.has(item.key) && seen.add(item.key))
  return {
    running: unique
      .filter(item => item.state === TaskActivityState.RUNNING)
      .sort(byTimeDesc('startedAt'))
      .slice(0, limit),
    finished: unique
      .filter(item => item.state !== TaskActivityState.RUNNING)
      .sort(byTimeDesc('updatedAt'))
      .slice(0, limit),
  }
}
