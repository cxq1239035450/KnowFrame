/**
 * @file 定时规则计算测试
 * @description 验证时区本地时刻换算为绝对时间（含夏令时）、各频率的执行日判断、时间窗口内到期时刻的计算（跨日、窗口边界）与下一次执行时间（当天已过顺延、每周选下一个执行日、仅手动为空）。
 */
import { IntelScheduleFrequency } from '@knowframe/shared'
import {
  dueSlots,
  isoWeekdayOf,
  nextSlotAt,
  runsOnDate,
  type TopicScheduleRule,
  zonedTimeToUtc,
} from '../schedule/topic-schedule'

const daily: TopicScheduleRule = {
  scheduleFrequency: IntelScheduleFrequency.DAILY,
  scheduleTimes: ['08:00', '14:30'],
  scheduleWeekdays: [],
}

describe('zonedTimeToUtc', () => {
  it('按时区换算本地时刻', () => {
    expect(zonedTimeToUtc('2026-01-01', '08:00', 'Asia/Shanghai').toISOString()).toBe(
      '2026-01-01T00:00:00.000Z',
    )
    expect(zonedTimeToUtc('2026-01-01', '00:30', 'Asia/Shanghai').toISOString()).toBe(
      '2025-12-31T16:30:00.000Z',
    )
    expect(zonedTimeToUtc('2026-01-01', '08:00', 'UTC').toISOString()).toBe(
      '2026-01-01T08:00:00.000Z',
    )
  })

  it('夏令时前后使用各自的偏移', () => {
    expect(zonedTimeToUtc('2026-01-15', '09:00', 'America/New_York').toISOString()).toBe(
      '2026-01-15T14:00:00.000Z',
    )
    expect(zonedTimeToUtc('2026-07-15', '09:00', 'America/New_York').toISOString()).toBe(
      '2026-07-15T13:00:00.000Z',
    )
  })
})

describe('runsOnDate', () => {
  it('2026-01-01 是周四，按频率判断执行日', () => {
    expect(isoWeekdayOf('2026-01-01')).toBe(4)
    expect(isoWeekdayOf('2026-01-04')).toBe(7)
    const weekdays = { ...daily, scheduleFrequency: IntelScheduleFrequency.WEEKDAYS }
    expect(runsOnDate(weekdays, '2026-01-02')).toBe(true)
    expect(runsOnDate(weekdays, '2026-01-03')).toBe(false)
    const weekly = {
      ...daily,
      scheduleFrequency: IntelScheduleFrequency.WEEKLY,
      scheduleWeekdays: [1, 4],
    }
    expect(runsOnDate(weekly, '2026-01-01')).toBe(true)
    expect(runsOnDate(weekly, '2026-01-02')).toBe(false)
    expect(runsOnDate(weekly, '2026-01-05')).toBe(true)
    expect(
      runsOnDate({ ...daily, scheduleFrequency: IntelScheduleFrequency.MANUAL }, '2026-01-01'),
    ).toBe(false)
  })
})

describe('dueSlots', () => {
  it('只返回 (since, until] 内的时刻，跨本地零点也能取到', () => {
    const slots = dueSlots(
      { ...daily, scheduleTimes: ['00:30', '08:00'] },
      new Date('2025-12-31T16:00:00.000Z'),
      new Date('2026-01-01T00:00:00.000Z'),
      'Asia/Shanghai',
    )
    expect(slots.map(slot => `${slot.dateKey} ${slot.time}`)).toEqual([
      '2026-01-01 00:30',
      '2026-01-01 08:00',
    ])
    expect(
      dueSlots(
        daily,
        new Date('2026-01-01T00:00:00.000Z'),
        new Date('2026-01-01T06:30:00.000Z'),
        'Asia/Shanghai',
      ).map(slot => slot.time),
    ).toEqual(['14:30'])
  })

  it('窗口为空或反向时没有到期时刻', () => {
    const at = new Date('2026-01-01T00:00:00.000Z')
    expect(dueSlots(daily, at, at, 'Asia/Shanghai')).toEqual([])
  })
})

describe('nextSlotAt', () => {
  it('当天时刻已过时顺延到下一个时刻或次日', () => {
    expect(
      nextSlotAt(daily, new Date('2026-01-01T00:00:00.000Z'), 'Asia/Shanghai')?.toISOString(),
    ).toBe('2026-01-01T06:30:00.000Z')
    expect(
      nextSlotAt(daily, new Date('2026-01-01T07:00:00.000Z'), 'Asia/Shanghai')?.toISOString(),
    ).toBe('2026-01-02T00:00:00.000Z')
  })

  it('每周选下一个执行日，工作日跳过周末，仅手动为空', () => {
    const weekly = {
      scheduleFrequency: IntelScheduleFrequency.WEEKLY,
      scheduleTimes: ['09:00'],
      scheduleWeekdays: [1],
    }
    expect(nextSlotAt(weekly, new Date('2026-01-01T00:00:00.000Z'), 'UTC')?.toISOString()).toBe(
      '2026-01-05T09:00:00.000Z',
    )
    const weekdays = { ...weekly, scheduleFrequency: IntelScheduleFrequency.WEEKDAYS }
    expect(nextSlotAt(weekdays, new Date('2026-01-02T10:00:00.000Z'), 'UTC')?.toISOString()).toBe(
      '2026-01-05T09:00:00.000Z',
    )
    expect(
      nextSlotAt(
        { ...weekly, scheduleFrequency: IntelScheduleFrequency.MANUAL },
        new Date('2026-01-01T00:00:00.000Z'),
        'UTC',
      ),
    ).toBeNull()
  })
})
