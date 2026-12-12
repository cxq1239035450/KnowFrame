/**
 * @file 爆款内容检索策略测试
 * @description 验证按批次 id 选出的搜索角度确定、数量固定且不重复，不同批次能轮换到不同角度；关键词顺序轮换不增删元素且确定；画像扩充搜索词按产品、类别、应用场景、关键词、Hashtag 正文的顺序整理，忽略大小写去重、去掉批次已有的检索词并受数量上限约束。
 */
import {
  buildProfileSearchTerms,
  pickSearchAngles,
  rotateTerms,
  SOCIAL_ANGLES_PER_BATCH,
  SOCIAL_SEARCH_ANGLES,
} from '../social/social-search-strategy'

const ids = Array.from(
  { length: 20 },
  (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
)

describe('pickSearchAngles', () => {
  it('同一批次结果确定，数量固定且不重复，不同批次轮换到不同角度', () => {
    const angles = pickSearchAngles(ids[0]!)
    expect(angles).toHaveLength(SOCIAL_ANGLES_PER_BATCH)
    expect(new Set(angles).size).toBe(SOCIAL_ANGLES_PER_BATCH)
    expect(pickSearchAngles(ids[0]!)).toEqual(angles)
    for (const angle of angles) expect(SOCIAL_SEARCH_ANGLES).toContain(angle)
    const firstAngles = new Set(ids.map(id => pickSearchAngles(id)[0]))
    expect(firstAngles.size).toBeGreaterThan(3)
  })
})

describe('rotateTerms', () => {
  it('只改变顺序且结果确定，少于两个时原样返回', () => {
    const terms = ['a', 'b', 'c', 'd']
    const rotated = rotateTerms(terms, ids[1]!)
    expect([...rotated].sort()).toEqual(terms)
    expect(rotateTerms(terms, ids[1]!)).toEqual(rotated)
    expect(new Set(ids.map(id => rotateTerms(terms, id)[0])).size).toBeGreaterThan(1)
    expect(rotateTerms(['a'], ids[1]!)).toEqual(['a'])
    expect(rotateTerms([], ids[1]!)).toEqual([])
  })
})

describe('buildProfileSearchTerms', () => {
  const profile = {
    products: [
      { name: 'Control Valve', category: '控制阀', description: '' },
      { name: 'Ball Valve', category: '控制阀', description: '' },
    ],
    applications: ['油气', '化工'],
    keywords: ['control valve', 'industrial valve'],
    hashtags: ['#valve', '#Industrial'],
  }

  it('按顺序整理，忽略大小写去重并去掉批次已有的检索词', () => {
    expect(buildProfileSearchTerms(profile, ['ball valve', '#valve'])).toEqual([
      'Control Valve',
      '控制阀',
      '油气',
      '化工',
      'industrial valve',
      'Industrial',
    ])
  })

  it('受数量上限约束', () => {
    expect(buildProfileSearchTerms(profile, [], 3)).toEqual([
      'Control Valve',
      'Ball Valve',
      '控制阀',
    ])
  })
})
