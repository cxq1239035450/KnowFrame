/**
 * @file 首页看板枚举
 * @description 定义应用功能页（看板卡片、待处理事项、最近动态与 Agent 建议操作的跳转目标，前端负责映射到具体路由）与待处理事项的紧急程度。
 */

/** 应用功能页；后端只返回功能页标识，不拼前端路由 */
export const AppSection = {
  INTEL: 'intel',
  VIDEO_ANALYSIS: 'video-analysis',
  VIDEO_STUDIO: 'video-studio',
  KNOWLEDGE: 'knowledge',
  KNOWLEDGE_APPROVALS: 'knowledge-approvals',
} as const
export type AppSection = (typeof AppSection)[keyof typeof AppSection]

/** 待处理事项的紧急程度 */
export const DashboardTodoLevel = {
  /** 失败，需要处理 */
  ERROR: 'error',
  /** 等待人工处理 */
  WARNING: 'warning',
  /** 可以继续推进 */
  INFO: 'info',
} as const
export type DashboardTodoLevel = (typeof DashboardTodoLevel)[keyof typeof DashboardTodoLevel]
