/**
 * @file 检索关键词与 Hashtag 规范化测试
 * @description 覆盖关键词去重、Hashtag 规范化（补 #、全角＃、大小写去重、无效值）、数量与长度上限，以及至少一个关键词或 Hashtag 的校验。
 */
import { INTEL_MAX_KEYWORD_LENGTH } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildSearchTerms,
  NEED_KEYWORD_OR_HASHTAG,
  normalizeHashtags,
  normalizeKeywords,
  validateHashtags,
} from './search-terms'

const LIMITS = { maxKeywords: 2, maxHashtags: 2 }

describe('normalizeKeywords', () => {
  it('去掉空白与重复的关键词', () => {
    expect(normalizeKeywords([' 护肤 ', '', '护肤', '彩妆'])).toEqual(['护肤', '彩妆'])
  })
})

describe('normalizeHashtags', () => {
  it('补全 #、兼容全角＃并忽略大小写去重', () => {
    expect(normalizeHashtags(['skincare', '#SkinCare', '＃美妆', ' '])).toEqual({
      ok: true,
      value: ['#skincare', '#美妆'],
    })
  })

  it('含空白或只有 # 的 Hashtag 无效', () => {
    expect(normalizeHashtags(['#skin care'])).toEqual({
      ok: false,
      error: '无效的 Hashtag：#skin care',
    })
    expect(validateHashtags(['#'])).toBe('无效的 Hashtag：#')
    expect(validateHashtags(['ok'])).toBeNull()
    expect(validateHashtags(undefined)).toBeNull()
  })
})

describe('buildSearchTerms', () => {
  it('返回规范化后的关键词与 Hashtag', () => {
    expect(buildSearchTerms({ keywords: ['a', ' a '], hashtags: ['b'] }, LIMITS)).toEqual({
      ok: true,
      keywords: ['a'],
      hashtags: ['#b'],
    })
  })

  it('只填 Hashtag 也可以，两者都为空时报错', () => {
    expect(buildSearchTerms({ keywords: [], hashtags: ['#b'] }, LIMITS).ok).toBe(true)
    expect(buildSearchTerms({ keywords: [' '], hashtags: [] }, LIMITS)).toEqual({
      ok: false,
      error: NEED_KEYWORD_OR_HASHTAG,
    })
  })

  it('校验数量与长度上限', () => {
    expect(buildSearchTerms({ keywords: ['a', 'b', 'c'], hashtags: [] }, LIMITS)).toEqual({
      ok: false,
      error: '最多 2 个关键词',
    })
    expect(buildSearchTerms({ keywords: [], hashtags: ['a', 'b', 'c'] }, LIMITS)).toEqual({
      ok: false,
      error: 'Hashtag 最多 2 个',
    })
    const long = 'a'.repeat(INTEL_MAX_KEYWORD_LENGTH + 1)
    expect(buildSearchTerms({ keywords: [long], hashtags: [] }, LIMITS).ok).toBe(false)
  })
})
