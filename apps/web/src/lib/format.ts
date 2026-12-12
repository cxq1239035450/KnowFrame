/**
 * @file 格式化工具
 * @description 把接口返回的 ISO 8601（UTC）时间按用户本地时区展示（含相对时间），以及文件大小、中文紧凑数字（万 / 亿）等通用展示格式。
 */
const DATE_TIME_FORMAT = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

const KB = 1024
const MB = KB * 1024
const GB = MB * 1024

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '-' : DATE_TIME_FORMAT.format(date)
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/** 相对时间：1 分钟内为“刚刚”，1 小时内按分钟、1 天内按小时，更早显示具体时间 */
export function formatRelativeTime(iso: string, now: number): string {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return '-'
  const diff = Math.max(0, now - time)
  if (diff < MINUTE_MS) return '刚刚'
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)} 分钟前`
  if (diff < DAY_MS) return `${Math.floor(diff / HOUR_MS)} 小时前`
  return formatDateTime(iso)
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '-'
  if (bytes < MB) return `${(bytes / KB).toFixed(1)} KB`
  if (bytes < GB) return `${(bytes / MB).toFixed(1)} MB`
  return `${(bytes / GB).toFixed(2)} GB`
}

/** 空值占位符：数据拿不到时显示，避免与真实的 0 混淆 */
export const EMPTY_VALUE = '—'

const COMPACT_UNITS = [
  { value: 1e8, suffix: '亿' },
  { value: 1e4, suffix: '万' },
] as const

/** 中文紧凑数字：12345 → 1.2万，123456789 → 1.2亿；不足一万原样显示，空值显示占位符 */
export function formatCompactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY_VALUE
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  if (abs < 1e4) return `${sign}${Math.round(abs)}`
  const index = COMPACT_UNITS.findIndex(unit => abs >= unit.value)
  const unit = COMPACT_UNITS[index] ?? COMPACT_UNITS[1]
  const rounded = Math.round((abs / unit.value) * 10) / 10
  // 9999.95万 四舍五入后为 10000万，应进位为 1亿
  const larger = COMPACT_UNITS[index - 1]
  if (larger && rounded * unit.value >= larger.value) {
    return `${sign}${Math.round((abs / larger.value) * 10) / 10}${larger.suffix}`
  }
  return `${sign}${rounded}${unit.suffix}`
}
