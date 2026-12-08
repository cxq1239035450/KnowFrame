/**
 * @file 按天统计工具
 * @description 计算用户时区下最近若干天的日期，并在 TypeORM 查询上按用户时区的自然日分组计数、补齐没有数据的日期；供各业务模块的首页概览服务生成趋势。
 */
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm'
import type { DashboardTrendPoint } from '@knowframe/shared'

/** 用户时区下连续的若干天，日期升序，最后一天是今天 */
export interface DayRange {
  timeZone: string
  days: string[]
}

const DAY_MS = 86_400_000

/** 某个时刻在指定时区下的日期 YYYY-MM-DD */
export function dateKeyIn(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find(item => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function recentDays(now: Date, timeZone: string, count: number): DayRange {
  // 只做日期加减，用 UTC 午夜避免夏令时切换影响
  const today = Date.parse(`${dateKeyIn(now, timeZone)}T00:00:00.000Z`)
  const days = Array.from({ length: count }, (_, index) =>
    new Date(today - (count - 1 - index) * DAY_MS).toISOString().slice(0, 10),
  )
  return { timeZone, days }
}

export function fillDays(
  range: DayRange,
  rows: readonly { day: string; count: string | number }[],
): DashboardTrendPoint[] {
  const counts = new Map(rows.map(row => [row.day, Number(row.count)]))
  return range.days.map(date => ({ date, value: counts.get(date) ?? 0 }))
}

export function sumPoints(points: readonly DashboardTrendPoint[]): number {
  return points.reduce((total, point) => total + point.value, 0)
}

/**
 * 在已带过滤条件的查询上按用户时区的自然日计数。column 使用实体属性路径（如 t.createdAt），
 * 由 TypeORM 转为列名；起点是第一天在用户时区的零点。
 */
export async function countByDay<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  column: string,
  range: DayRange,
): Promise<DashboardTrendPoint[]> {
  const rows = await query
    .select(`to_char(${column} AT TIME ZONE :dayTimeZone, 'YYYY-MM-DD')`, 'day')
    .addSelect('COUNT(*)', 'count')
    .andWhere(`${column} >= CAST(:dayStart AS timestamp) AT TIME ZONE :dayTimeZone`, {
      dayTimeZone: range.timeZone,
      dayStart: range.days[0],
    })
    .groupBy('day')
    .getRawMany<{ day: string; count: string }>()
  return fillDays(range, rows)
}
