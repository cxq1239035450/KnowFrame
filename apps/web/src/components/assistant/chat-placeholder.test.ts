/**
 * @file 对话输入框参数占位测试
 * @description 验证按顺序查找【…】参数位置、括号不闭合时不返回位置，以及是否还有待填参数的判断。
 */
import { describe, expect, it } from 'vitest'
import { hasPlaceholder, nextPlaceholderRange } from './chat-placeholder'
describe('nextPlaceholderRange', () => {
  const text = '采集关键词：【关键词】，市场：【全球】'

  it('按顺序找到参数位置（含括号）', () => {
    const first = nextPlaceholderRange(text)
    expect(first && text.slice(first.start, first.end)).toBe('【关键词】')
    const second = nextPlaceholderRange(text, first?.end)
    expect(second && text.slice(second.start, second.end)).toBe('【全球】')
    expect(nextPlaceholderRange(text, second?.end)).toBeUndefined()
  })

  it('没有参数或括号不闭合时返回 undefined', () => {
    expect(nextPlaceholderRange('列出待审批候选')).toBeUndefined()
    expect(nextPlaceholderRange('关键词：【未闭合')).toBeUndefined()
  })

  it('hasPlaceholder 判断是否还有待填参数', () => {
    expect(hasPlaceholder(text)).toBe(true)
    expect(hasPlaceholder('采集关键词：阀门')).toBe(false)
  })
})
