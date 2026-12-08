/**
 * @file 按天统计工具测试
 * @description 验证用户时区下的日期计算（跨日、跨月、夏令时切换）、最近若干天的日期序列，以及补齐没有数据的日期与求和。
 */
import { dateKeyIn, fillDays, recentDays, sumPoints } from '../day-range.util'

describe('dateKeyIn', () => {
  it('按时区换算日期', () => {
    const instant = new Date('2026-03-31T18:30:00.000Z')
    expect(dateKeyIn(instant, 'UTC')).toBe('2026-03-31')
    expect(dateKeyIn(instant, 'Asia/Shanghai')).toBe('2026-04-01')
    expect(dateKeyIn(instant, 'America/Los_Angeles')).toBe('2026-03-31')
  })
})

describe('recentDays', () => {
  it('返回以今天结尾、升序连续的日期，可以跨月', () => {
    expect(recentDays(new Date('2026-03-02T20:00:00.000Z'), 'Asia/Shanghai', 7)).toEqual({
      timeZone: 'Asia/Shanghai',
      days: [
        '2026-02-25',
        '2026-02-26',
        '2026-02-27',
        '2026-02-28',
        '2026-03-01',
        '2026-03-02',
        '2026-03-03',
      ],
    })
  })

  it('夏令时切换当周仍然每天一个日期', () => {
    const { days } = recentDays(new Date('2026-03-10T12:00:00.000Z'), 'America/New_York', 3)
    expect(days).toEqual(['2026-03-08', '2026-03-09', '2026-03-10'])
  })
})

describe('fillDays', () => {
  it('补齐没有数据的日期，忽略范围外的日期', () => {
    const range = { timeZone: 'UTC', days: ['2026-01-01', '2026-01-02', '2026-01-03'] }
    const points = fillDays(range, [
      { day: '2026-01-02', count: '4' },
      { day: '2025-12-31', count: 9 },
    ])
    expect(points).toEqual([
      { date: '2026-01-01', value: 0 },
      { date: '2026-01-02', value: 4 },
      { date: '2026-01-03', value: 0 },
    ])
    expect(sumPoints(points)).toBe(4)
  })
})
