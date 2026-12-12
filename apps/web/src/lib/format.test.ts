/**
 * @file 格式化工具测试
 * @description 覆盖时间格式化的空值处理、相对时间、文件大小的单位换算与中文紧凑数字（含空值与进位）。
 */
import { describe, expect, it } from 'vitest'
import { formatBytes, formatCompactNumber, formatDateTime, formatRelativeTime } from './format'

describe('formatDateTime', () => {
  it('空值与非法时间显示占位符', () => {
    expect(formatDateTime(null)).toBe('-')
    expect(formatDateTime('not-a-date')).toBe('-')
  })

  it('合法时间按本地时区格式化', () => {
    expect(formatDateTime('2026-01-02T03:04:05.000Z')).toMatch(/2026/)
  })
})

describe('formatRelativeTime', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z')

  it('1 分钟内为刚刚，未来时间也算刚刚', () => {
    expect(formatRelativeTime('2026-12-08T11:59:30.000Z', now)).toBe('刚刚')
    expect(formatRelativeTime('2026-12-08T12:05:00.000Z', now)).toBe('刚刚')
  })

  it('1 小时内按分钟，1 天内按小时，更早显示具体时间', () => {
    expect(formatRelativeTime('2026-12-08T11:15:00.000Z', now)).toBe('45 分钟前')
    expect(formatRelativeTime('2026-12-08T09:00:00.000Z', now)).toBe('3 小时前')
    expect(formatRelativeTime('2026-12-06T09:00:00.000Z', now)).toMatch(/2026/)
    expect(formatRelativeTime('bad', now)).toBe('-')
  })
})

describe('formatBytes', () => {
  it('按 KB / MB / GB 换算', () => {
    expect(formatBytes(512)).toBe('0.5 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatBytes(3 * 1024 * 1024 * 1024)).toBe('3.00 GB')
  })

  it('非法值显示占位符', () => {
    expect(formatBytes(-1)).toBe('-')
    expect(formatBytes(undefined)).toBe('-')
  })
})

describe('formatCompactNumber', () => {
  it('不足一万原样显示，0 显示为 0', () => {
    expect(formatCompactNumber(0)).toBe('0')
    expect(formatCompactNumber(9999)).toBe('9999')
  })

  it('按万、亿换算并保留一位小数', () => {
    expect(formatCompactNumber(12_345)).toBe('1.2万')
    expect(formatCompactNumber(10_000)).toBe('1万')
    expect(formatCompactNumber(1_234_567)).toBe('123.5万')
    expect(formatCompactNumber(123_456_789)).toBe('1.2亿')
  })

  it('四舍五入后达到更大单位时进位', () => {
    expect(formatCompactNumber(99_999_999)).toBe('1亿')
  })

  it('空值显示占位符而不是 0', () => {
    expect(formatCompactNumber(null)).toBe('—')
    expect(formatCompactNumber(undefined)).toBe('—')
    expect(formatCompactNumber(Number.NaN)).toBe('—')
  })
})
