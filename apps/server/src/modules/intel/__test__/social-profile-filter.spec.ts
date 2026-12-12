/**
 * @file 企业画像过滤测试
 * @description 覆盖爆款内容命中画像“不想要的内容”的确定性过滤：命中标题、文案、Hashtag 或内容标签时丢弃，未命中时保留，大小写与 # 不影响匹配。
 */
import { matchExcludedContent } from '../social/social-profile-filter'

const video = {
  title: 'Replacing a Leaking Main Water Shut Off Valve',
  description: '房主 DIY 更换主进水关断阀',
  hashtags: ['#plumbing', '#DIY'],
  contentTags: ['主进水关断阀', '漏水维修'],
}

describe('matchExcludedContent', () => {
  it('标题、文案或标签命中词条时返回命中的词条', () => {
    expect(matchExcludedContent(video, ['房主 diy'])).toBe('房主 diy')
    expect(matchExcludedContent(video, ['漏水维修'])).toBe('漏水维修')
  })

  it('大小写与 # 不影响匹配', () => {
    expect(matchExcludedContent(video, ['diy'])).toBe('diy')
    expect(matchExcludedContent(video, ['PLUMBING'])).toBe('PLUMBING')
  })

  it('未命中时返回 null；词条为空白时跳过', () => {
    expect(matchExcludedContent(video, ['家装水管 DIY'])).toBeNull()
    expect(matchExcludedContent(video, ['汽配气门'])).toBeNull()
    expect(matchExcludedContent(video, ['', '  '])).toBeNull()
    expect(matchExcludedContent(video, [])).toBeNull()
  })
})
