/**
 * @file 企业画像目录工具测试
 * @description 覆盖画像显示名（有企业名称用名称，否则用官网）与知识内容归属企业的显示文字（通用、已知企业、已删除的企业）。
 */
import { describe, expect, it } from 'vitest'
import { ownerLabel, profileDisplayName } from './enterprise-profiles'

describe('profileDisplayName', () => {
  it('生成完成后用企业名称，没有内容时用官网', () => {
    expect(
      profileDisplayName({ website: 'https://dqsvalve.com/', content: { name: '德谦盛' } }),
    ).toBe('德谦盛')
    expect(profileDisplayName({ website: 'https://dqsvalve.com/', content: null })).toBe(
      'https://dqsvalve.com/',
    )
  })
})

describe('ownerLabel', () => {
  const names = new Map([['p-1', '德谦盛']])

  it('没有归属为通用，已知画像显示名称，画像已删除时提示', () => {
    expect(ownerLabel(null, names)).toBe('通用')
    expect(ownerLabel('p-1', names)).toBe('德谦盛')
    expect(ownerLabel('p-2', names)).toBe('已删除的企业')
  })
})
