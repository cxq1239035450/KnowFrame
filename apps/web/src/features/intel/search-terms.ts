/**
 * @file 检索关键词与 Hashtag 规范化
 * @description 行业采集配置与手动采集表单共用的检索词处理：关键词去空白去重、Hashtag 用 shared 的 normalizeHashtag 规范化并忽略大小写去重，校验数量与长度上限以及“至少一个关键词或 Hashtag”，给出中文提示；纯函数。
 */
import {
  INTEL_MAX_HASHTAG_LENGTH,
  INTEL_MAX_KEYWORD_LENGTH,
  normalizeHashtag,
} from '@knowframe/shared'

export const NEED_KEYWORD_OR_HASHTAG = '至少填写一个关键词或 Hashtag'

export function normalizeKeywords(keywords: readonly string[]): string[] {
  return [...new Set(keywords.map(keyword => keyword.trim()).filter(Boolean))]
}

export type HashtagsResult = { ok: true; value: string[] } | { ok: false; error: string }

/** 逐个规范化为 `#正文`，空白项忽略，忽略大小写去重；遇到无效的 Hashtag 时返回错误 */
export function normalizeHashtags(values: readonly string[]): HashtagsResult {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of values) {
    if (!raw.trim()) continue
    const tag = normalizeHashtag(raw)
    if (tag === null || tag.length > INTEL_MAX_HASHTAG_LENGTH) {
      return { ok: false, error: `无效的 Hashtag：${raw}` }
    }
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(tag)
  }
  return { ok: true, value: result }
}

/** 表单校验用：返回第一个错误提示，没有错误时为 null */
export function validateHashtags(values: readonly string[] | undefined): string | null {
  const result = normalizeHashtags(values ?? [])
  return result.ok ? null : result.error
}

export interface SearchTermLimits {
  maxKeywords: number
  maxHashtags: number
}

export type SearchTermsResult =
  { ok: true; keywords: string[]; hashtags: string[] } | { ok: false; error: string }

export function buildSearchTerms(
  input: { keywords: readonly string[]; hashtags: readonly string[] },
  limits: SearchTermLimits,
): SearchTermsResult {
  const keywords = normalizeKeywords(input.keywords)
  if (keywords.length > limits.maxKeywords) {
    return { ok: false, error: `最多 ${limits.maxKeywords} 个关键词` }
  }
  if (keywords.some(keyword => keyword.length > INTEL_MAX_KEYWORD_LENGTH)) {
    return { ok: false, error: `每个关键词不能超过 ${INTEL_MAX_KEYWORD_LENGTH} 个字` }
  }
  const hashtags = normalizeHashtags(input.hashtags)
  if (!hashtags.ok) return hashtags
  if (hashtags.value.length > limits.maxHashtags) {
    return { ok: false, error: `Hashtag 最多 ${limits.maxHashtags} 个` }
  }
  if (keywords.length + hashtags.value.length === 0) {
    return { ok: false, error: NEED_KEYWORD_OR_HASHTAG }
  }
  return { ok: true, keywords, hashtags: hashtags.value }
}
