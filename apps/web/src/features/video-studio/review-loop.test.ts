/**
 * @file 审核与优化循环规则测试
 * @description 验证已用时 m:ss 文案、5 分钟卡住阈值，以及主按钮在重新审核与生成镜头之间的选择。
 */
import { describe, expect, it } from 'vitest'
import {
  formatElapsedClock,
  isReviewStuck,
  REVIEW_STUCK_SECONDS,
  reviewPrimaryAction,
} from './review-loop'

describe('审核与优化循环', () => {
  it('已用时格式为 m:ss，负数按 0 处理', () => {
    expect(formatElapsedClock(0)).toBe('0:00')
    expect(formatElapsedClock(65)).toBe('1:05')
    expect(formatElapsedClock(600.7)).toBe('10:00')
    expect(formatElapsedClock(-3)).toBe('0:00')
  })

  it('超过 5 分钟提示可能卡住', () => {
    expect(isReviewStuck(REVIEW_STUCK_SECONDS - 1)).toBe(false)
    expect(isReviewStuck(REVIEW_STUCK_SECONDS)).toBe(true)
  })

  it('审核过期时重新审核；未通过且有待处理建议时先优化；通过或全部处理时生成镜头', () => {
    expect(reviewPrimaryAction({ current: false, passed: true, pending: 0 })).toBe('review')
    expect(reviewPrimaryAction({ current: true, passed: false, pending: 2 })).toBe('review')
    expect(reviewPrimaryAction({ current: true, passed: false, pending: 0 })).toBe('generate')
    expect(reviewPrimaryAction({ current: true, passed: true, pending: 3 })).toBe('generate')
  })
})
