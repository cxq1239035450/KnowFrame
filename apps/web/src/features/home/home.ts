/**
 * @file 首页展示配置与纯函数
 * @description 功能页到前端路由与标签颜色的映射、待处理事项紧急程度的展示配置、用户时区、Agent 回答是否仍在进行与可否重新回答的判断，以及趋势小图的坐标计算。
 */
import {
  AppSection,
  type AssistantMessage,
  AssistantMessageRole,
  AssistantMessageStatus,
  DashboardTodoLevel,
  type DashboardTrendPoint,
} from '@knowframe/shared'

/** 功能页标识与前端路由一一对应：/intel、/video-studio 等 */
export function sectionPath(section: AppSection): string {
  return `/${section}`
}

export const SECTION_TAG_COLORS: Record<AppSection, string> = {
  [AppSection.INTEL]: 'blue',
  [AppSection.VIDEO_ANALYSIS]: 'purple',
  [AppSection.VIDEO_STUDIO]: 'magenta',
  [AppSection.KNOWLEDGE]: 'green',
  [AppSection.KNOWLEDGE_APPROVALS]: 'orange',
}

export const TODO_LEVEL_META: Record<DashboardTodoLevel, { color: string; label: string }> = {
  [DashboardTodoLevel.ERROR]: { color: 'error', label: '失败' },
  [DashboardTodoLevel.WARNING]: { color: 'warning', label: '待处理' },
  [DashboardTodoLevel.INFO]: { color: 'processing', label: '可推进' },
}

/** 浏览器所在的 IANA 时区，取不到时按 UTC */
export function getUserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** 回答仍在排队或执行，需要继续轮询 */
export function isReplyPending(message: AssistantMessage): boolean {
  return message.status === AssistantMessageStatus.RUNNING && !message.interrupted
}

export function hasPendingReply(messages: readonly AssistantMessage[] | undefined): boolean {
  return messages?.some(isReplyPending) ?? false
}

/** 只有会话中最后一条失败或中断的回答可以重新回答，与后端规则一致 */
export function findRetryableReply(
  messages: readonly AssistantMessage[] | undefined,
): AssistantMessage | undefined {
  const last = messages?.[messages.length - 1]
  if (!last || last.role !== AssistantMessageRole.ASSISTANT) return undefined
  const stuck = last.status === AssistantMessageStatus.RUNNING && last.interrupted
  return last.status === AssistantMessageStatus.FAILED || stuck ? last : undefined
}

export interface SparkBox {
  width: number
  height: number
  padding: number
}

export interface SparkPoint extends DashboardTrendPoint {
  x: number
  y: number
}

/** 日期均匀分布在横轴；纵轴按最大值缩放，全为 0 时贴着底线 */
export function buildSparkPoints(
  points: readonly DashboardTrendPoint[],
  box: SparkBox,
): SparkPoint[] {
  const max = Math.max(0, ...points.map(point => point.value))
  const innerWidth = box.width - box.padding * 2
  const innerHeight = box.height - box.padding * 2
  const step = points.length > 1 ? innerWidth / (points.length - 1) : 0
  return points.map((point, index) => ({
    ...point,
    x: points.length > 1 ? box.padding + index * step : box.width / 2,
    y: box.height - box.padding - (max > 0 ? (point.value / max) * innerHeight : 0),
  }))
}

export function toSparkPath(points: readonly SparkPoint[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ')
}

/** YYYY-MM-DD → MM-DD */
export function formatShortDate(date: string): string {
  return date.slice(5)
}
