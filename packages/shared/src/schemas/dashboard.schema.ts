/**
 * @file 首页看板 schema
 * @description 定义首页看板接口的查询参数（用户时区）与返回结构：各模块核心数字、待处理事项、最近动态、近 7 天趋势，以及 Bot 评分表健康度与入库双审一致性汇总；各业务模块的概览结构相同，由首页模块合并。
 */
import { z } from 'zod'
import { AppSection, DashboardTodoLevel } from '../enums/dashboard.enum'
import {
  DashboardCandidateAuditSchema,
  DashboardScorecardAuditSchema,
  EMPTY_CANDIDATE_AUDIT,
  EMPTY_SCORECARD_AUDIT,
} from './bot-audit.schema'

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

/** 用户时区（IANA 名称），用于按天统计趋势；不传时按 UTC */
export const TimeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, '不是有效的 IANA 时区')

export const DashboardQuerySchema = z.object({
  timeZone: TimeZoneSchema.default('UTC'),
})
export type DashboardQuery = z.infer<typeof DashboardQuerySchema>

/** 一个核心数字卡片 */
export const DashboardMetricSchema = z.object({
  /** 稳定标识，如 intel.items */
  key: z.string(),
  section: z.enum(AppSection),
  label: z.string(),
  value: z.number(),
  /** 补充说明，如“近 7 天 +12” */
  hint: z.string().nullable(),
})
export type DashboardMetric = z.infer<typeof DashboardMetricSchema>

/** 一项待处理事项，只返回数量大于 0 的 */
export const DashboardTodoSchema = z.object({
  key: z.string(),
  section: z.enum(AppSection),
  /** 完整描述，如“3 条入库候选待审批” */
  label: z.string(),
  count: z.number().int().min(1),
  level: z.enum(DashboardTodoLevel),
})
export type DashboardTodo = z.infer<typeof DashboardTodoSchema>

/** 一条最近动态 */
export const DashboardActivitySchema = z.object({
  /** <类型>-<记录 id>，在看板中唯一 */
  id: z.string(),
  section: z.enum(AppSection),
  title: z.string(),
  description: z.string(),
  occurredAt: z.iso.datetime(),
})
export type DashboardActivity = z.infer<typeof DashboardActivitySchema>

export const DashboardTrendPointSchema = z.object({
  /** 用户时区下的日期 YYYY-MM-DD */
  date: z.iso.date(),
  value: z.number().int().min(0),
})
export type DashboardTrendPoint = z.infer<typeof DashboardTrendPointSchema>

/** 一条按天统计的趋势，日期升序、连续且覆盖每一天 */
export const DashboardTrendSchema = z.object({
  key: z.string(),
  section: z.enum(AppSection),
  label: z.string(),
  points: z.array(DashboardTrendPointSchema),
})
export type DashboardTrend = z.infer<typeof DashboardTrendSchema>

/** 一个业务模块的概览，首页模块把各模块的概览合并为看板 */
export const DashboardOverviewSchema = z.object({
  metrics: z.array(DashboardMetricSchema),
  todos: z.array(DashboardTodoSchema),
  activities: z.array(DashboardActivitySchema),
  trends: z.array(DashboardTrendSchema),
  scorecardAudit: DashboardScorecardAuditSchema.default(EMPTY_SCORECARD_AUDIT),
  candidateAudit: DashboardCandidateAuditSchema.default(EMPTY_CANDIDATE_AUDIT),
})
export type DashboardOverview = z.infer<typeof DashboardOverviewSchema>

export const DashboardSchema = DashboardOverviewSchema.extend({
  timeZone: z.string(),
  generatedAt: z.iso.datetime(),
})
export type Dashboard = z.infer<typeof DashboardSchema>
