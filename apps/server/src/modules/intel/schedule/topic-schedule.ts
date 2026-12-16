/**
 * @file 行业采集配置定时规则计算
 * @description 按配置的频率、执行时刻与每周执行日，在指定 IANA 时区下计算某段时间内到期的执行时刻与下一次执行时间；纯函数，不依赖时区库，用 Intl 求时区偏移。
 */
import { IntelScheduleFrequency } from '@knowframe/shared'
import { dateKeyIn } from '@utils/day-range.util'

export interface TopicScheduleRule {
  scheduleFrequency: IntelScheduleFrequency
  scheduleTimes: readonly string[]
  scheduleWeekdays: readonly number[]
}

/** 一次到期的执行：本地日期、本地时刻与对应的绝对时间 */
export interface ScheduleSlot {
  dateKey: string
  time: string
  at: Date
}

const DAY_MS = 24 * 60 * 60 * 1000
/** 查找下一次执行时最多向后看的天数，覆盖每周频率 */
const LOOKAHEAD_DAYS = 8

const pad = (value: number): string => String(value).padStart(2, '0')

// 调度每分钟对每个配置换算多次，按时区复用格式化器
const offsetFormatters = new Map<string, Intl.DateTimeFormat>()

function offsetFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = offsetFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    offsetFormatters.set(timeZone, formatter)
  }
  return formatter
}

function parseDateKey(dateKey: string): [number, number, number] {
  const [year = 0, month = 1, day = 1] = dateKey.split('-').map(Number)
  return [year, month, day]
}

function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = parseDateKey(dateKey)
  const shifted = new Date(Date.UTC(year, month - 1, day) + days * DAY_MS)
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`
}

/** ISO 星期：1 = 周一，7 = 周日 */
export function isoWeekdayOf(dateKey: string): number {
  const [year, month, day] = parseDateKey(dateKey)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7
}

/** 时区在该时刻相对 UTC 的偏移（毫秒，东为正） */
function timeZoneOffsetMs(instant: number, timeZone: string): number {
  const parts = offsetFormatter(timeZone).formatToParts(new Date(instant))
  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find(item => item.type === type)?.value ?? 0)
  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  )
  return asUtc - Math.floor(instant / 1000) * 1000
}

/** 时区本地日期与时刻对应的绝对时间；夏令时跳过的时刻按跳变后的偏移换算 */
export function zonedTimeToUtc(dateKey: string, time: string, timeZone: string): Date {
  const [year, month, day] = parseDateKey(dateKey)
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  const local = Date.UTC(year, month - 1, day, hour, minute)
  const first = local - timeZoneOffsetMs(local, timeZone)
  const second = local - timeZoneOffsetMs(first, timeZone)
  return new Date(second)
}

/** 该本地日期是否执行 */
export function runsOnDate(rule: TopicScheduleRule, dateKey: string): boolean {
  switch (rule.scheduleFrequency) {
    case IntelScheduleFrequency.DAILY:
      return true
    case IntelScheduleFrequency.WEEKDAYS:
      return isoWeekdayOf(dateKey) <= 5
    case IntelScheduleFrequency.WEEKLY:
      return rule.scheduleWeekdays.includes(isoWeekdayOf(dateKey))
    case IntelScheduleFrequency.MANUAL:
      return false
  }
}

function slotsOnDate(rule: TopicScheduleRule, dateKey: string, timeZone: string): ScheduleSlot[] {
  if (!runsOnDate(rule, dateKey)) return []
  return [...rule.scheduleTimes]
    .sort()
    .map(time => ({ dateKey, time, at: zonedTimeToUtc(dateKey, time, timeZone) }))
}

/** 落在 (since, until] 内的执行时刻，按时间先后排列 */
export function dueSlots(
  rule: TopicScheduleRule,
  since: Date,
  until: Date,
  timeZone: string,
): ScheduleSlot[] {
  if (until <= since) return []
  const last = dateKeyIn(until, timeZone)
  const slots: ScheduleSlot[] = []
  // 多看前一天，覆盖时区换算后跨日的时刻
  for (let key = shiftDateKey(dateKeyIn(since, timeZone), -1); key <= last;) {
    for (const slot of slotsOnDate(rule, key, timeZone)) {
      if (slot.at > since && slot.at <= until) slots.push(slot)
    }
    key = shiftDateKey(key, 1)
  }
  return slots.sort((a, b) => a.at.getTime() - b.at.getTime())
}

/** 晚于 after 的下一次执行时间；仅手动或没有可执行的日期时为 null */
export function nextSlotAt(rule: TopicScheduleRule, after: Date, timeZone: string): Date | null {
  const start = dateKeyIn(after, timeZone)
  for (let offset = 0; offset <= LOOKAHEAD_DAYS; offset += 1) {
    const slot = slotsOnDate(rule, shiftDateKey(start, offset), timeZone).find(
      item => item.at > after,
    )
    if (slot) return slot.at
  }
  return null
}
