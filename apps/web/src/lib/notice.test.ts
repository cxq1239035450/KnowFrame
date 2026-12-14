/**
 * @file 页面提示优先级测试
 * @description 验证多条提示只保留最高优先级的一条、空值被忽略，以及提示级别到 Alert 类型的映射。
 */
import { describe, expect, it } from 'vitest'
import { noticeAlertType, pickNotice } from './notice'

describe('pickNotice', () => {
  it('错误优先于失败、中断和进度', () => {
    const picked = pickNotice([
      { kind: 'progress', id: 1 },
      { kind: 'interrupted', id: 2 },
      { kind: 'failure', id: 3 },
      { kind: 'error', id: 4 },
    ])
    expect(picked?.id).toBe(4)
  })
  it('忽略空值，同级保留先出现的一条', () => {
    expect(pickNotice([null, false, undefined, ''])).toBeUndefined()
    expect(
      pickNotice([undefined, { kind: 'progress', id: 1 }, { kind: 'progress', id: 2 }])?.id,
    ).toBe(1)
    expect(
      pickNotice([
        { kind: 'notice', id: 1 },
        { kind: 'progress', id: 2 },
      ])?.id,
    ).toBe(2)
  })
  it('错误和失败显示为错误，进度为信息，其余为警告', () => {
    expect(noticeAlertType('error')).toBe('error')
    expect(noticeAlertType('failure')).toBe('error')
    expect(noticeAlertType('progress')).toBe('info')
    expect(noticeAlertType('interrupted')).toBe('warning')
    expect(noticeAlertType('notice')).toBe('warning')
  })
})
