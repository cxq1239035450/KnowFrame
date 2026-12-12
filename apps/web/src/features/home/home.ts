/**
 * @file 首页展示配置与纯函数
 * @description 管理首页路由与状态文案、最近会话筛选、回答状态判断和待办指令。
 */
import {
  APP_SECTION_LABELS,
  AppSection,
  type AssistantConversation,
  type AssistantMessage,
  AssistantMessageRole,
  AssistantMessageStatus,
  type DashboardMetric,
  type DashboardTodo,
  type DashboardTrend,
  DashboardTodoLevel,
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

/** 仅突出有同口径日趋势的情报指标。其余指标继续按接口顺序排列。 */
export function groupDashboardMetrics(
  metrics: readonly DashboardMetric[],
  trends: readonly DashboardTrend[],
): {
  highlights: { metric: DashboardMetric; trend: DashboardTrend }[]
  remaining: DashboardMetric[]
} {
  const highlights = ['intel.items', 'intel.socialVideos'].flatMap(key => {
    const metric = metrics.find(item => item.key === key)
    const trend = trends.find(item => item.key === key)
    return metric && trend?.points.length ? [{ metric, trend }] : []
  })
  return {
    highlights,
    remaining: metrics.filter(item => !highlights.some(({ metric }) => metric.key === item.key)),
  }
}

/** 服务端已按最后消息时间排序，筛选时保留这个顺序。 */
export function filterConversations(
  conversations: readonly AssistantConversation[],
  query: string,
): readonly AssistantConversation[] {
  const keyword = query.trim().toLowerCase()
  return keyword
    ? conversations.filter(item => item.title.toLowerCase().includes(keyword))
    : conversations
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

/** “交给 Agent”时发送的指令：带上事项所在功能页，要求先查明原因再按风险分级处理 */
export function todoPrompt(todo: DashboardTodo): string {
  return `帮我处理这项待办：${todo.label}（${APP_SECTION_LABELS[todo.section]}）。先查明原因，能直接处理的直接处理，审批、渲染、发布这类操作生成待确认单。`
}

/** YYYY-MM-DD → MM-DD */
export function formatShortDate(date: string): string {
  return date.slice(5)
}
