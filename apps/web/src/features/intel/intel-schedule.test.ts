/**
 * @file 每日定时采集展示工具测试
 * @description 覆盖每天固定时刻的 cron 描述、越界与复杂表达式的原样展示，以及参与采集的行业采集配置数量文案。
 */
import { describe, expect, it } from 'vitest'
import { describeCron, describeScheduleScope } from './intel-schedule'

describe('describeCron', () => {
  it('每天固定时刻显示为中文', () => {
    expect(describeCron('0 8 * * *', 'Asia/Shanghai')).toBe('每天 08:00（Asia/Shanghai）')
    expect(describeCron(' 30  21 * * * ', 'UTC')).toBe('每天 21:30（UTC）')
  })

  it('越界或复杂表达式原样显示', () => {
    expect(describeCron('0 25 * * *', 'UTC')).toBe('0 25 * * *（UTC）')
    expect(describeCron('0 8 * * 1-5', 'UTC')).toBe('0 8 * * 1-5（UTC）')
    expect(describeCron('*/15 * * * *', 'UTC')).toBe('*/15 * * * *（UTC）')
  })
})

describe('describeScheduleScope', () => {
  it('显示启用中的行业采集配置数量', () => {
    expect(describeScheduleScope(3)).toBe('启用中的行业采集配置 3 个')
    expect(describeScheduleScope(0)).toBe('启用中的行业采集配置 0 个')
  })
})
