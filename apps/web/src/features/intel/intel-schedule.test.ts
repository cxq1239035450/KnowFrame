/**
 * @file 定时采集展示工具测试
 * @description 覆盖执行时间可选项、各频率的定时规则描述（时间排序、星期排序、仅手动）、定时采集内容描述与参与配置数量文案。
 */
import { describe, expect, it } from 'vitest'
import {
  describeCollectContent,
  describeScheduleScope,
  describeTopicSchedule,
  SCHEDULE_TIME_OPTIONS,
} from './intel-schedule'

describe('SCHEDULE_TIME_OPTIONS', () => {
  it('每半小时一个，从 00:00 到 23:30', () => {
    expect(SCHEDULE_TIME_OPTIONS).toHaveLength(48)
    expect(SCHEDULE_TIME_OPTIONS[0]?.value).toBe('00:00')
    expect(SCHEDULE_TIME_OPTIONS[17]?.value).toBe('08:30')
    expect(SCHEDULE_TIME_OPTIONS.at(-1)?.value).toBe('23:30')
  })
})

describe('describeTopicSchedule', () => {
  const base = { scheduleTimes: ['20:00', '08:00'], scheduleWeekdays: [3, 1] }

  it('每天与工作日按时间先后列出执行时间', () => {
    expect(describeTopicSchedule({ ...base, scheduleFrequency: 'daily' })).toBe('每天 08:00、20:00')
    expect(describeTopicSchedule({ ...base, scheduleFrequency: 'weekdays' })).toBe(
      '工作日 08:00、20:00',
    )
  })

  it('每周列出星期，按周一到周日排序', () => {
    expect(
      describeTopicSchedule({ ...base, scheduleFrequency: 'weekly', scheduleTimes: ['09:30'] }),
    ).toBe('每周一、三 09:30')
    expect(
      describeTopicSchedule({
        scheduleFrequency: 'weekly',
        scheduleTimes: ['08:00'],
        scheduleWeekdays: [7],
      }),
    ).toBe('每周日 08:00')
  })

  it('仅手动时不显示时间', () => {
    expect(describeTopicSchedule({ ...base, scheduleFrequency: 'manual' })).toBe('仅手动')
  })
})

describe('describeCollectContent', () => {
  it('列出定时采集的内容', () => {
    expect(describeCollectContent({ collectNews: true, collectSocial: true })).toBe(
      '热点资讯 + 爆款内容',
    )
    expect(describeCollectContent({ collectNews: false, collectSocial: true })).toBe('爆款内容')
    expect(describeCollectContent({ collectNews: true, collectSocial: false })).toBe('热点资讯')
    expect(describeCollectContent({ collectNews: false, collectSocial: false })).toBe('未选择')
  })
})

describe('describeScheduleScope', () => {
  it('显示参与定时采集的配置数量', () => {
    expect(describeScheduleScope(3)).toBe('3 个配置参与定时采集')
    expect(describeScheduleScope(0)).toBe('0 个配置参与定时采集')
  })
})
