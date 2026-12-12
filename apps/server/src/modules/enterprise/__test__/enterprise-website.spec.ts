/**
 * @file 企业官网链接工具测试
 * @description 验证官网域名归一化（小写、去掉 www.）与“是否属于该官网”的判断（同域名、子域名、站外与非 http 链接）。
 */
import { isSameSite, websiteHostOf } from '../profiles/enterprise-website'

describe('enterprise-website', () => {
  it('域名小写并去掉 www.', () => {
    expect(websiteHostOf('https://WWW.DQSValve.com/en/')).toBe('dqsvalve.com')
  })

  it('同域名与子域名属于该官网，站外、相似后缀与非 http 链接不属于', () => {
    expect(isSameSite('https://www.dqsvalve.com/products', 'dqsvalve.com')).toBe(true)
    expect(isSameSite('https://shop.dqsvalve.com/a', 'dqsvalve.com')).toBe(true)
    expect(isSameSite('https://notdqsvalve.com/', 'dqsvalve.com')).toBe(false)
    expect(isSameSite('https://example.com/dqsvalve.com', 'dqsvalve.com')).toBe(false)
    expect(isSameSite('ftp://dqsvalve.com/', 'dqsvalve.com')).toBe(false)
    expect(isSameSite('not a url', 'dqsvalve.com')).toBe(false)
  })
})
