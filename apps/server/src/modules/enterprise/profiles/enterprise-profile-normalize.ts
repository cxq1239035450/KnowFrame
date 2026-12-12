/**
 * @file 企业画像结果规范化
 * @description 纯函数：把 Agent 返回的企业画像规整为符合 EnterpriseProfileContentSchema 的结构——文字去空白并按上限截断、列表去空去重并截取上限条数、Hashtag 规范化为 #正文、无效的置信度按 low 处理；依据只保留该官网（同域名或子域名）的页面。仍不可用（如没有名称、产品、关键词或官网依据）时抛出 EnterpriseOutputError。
 */
import { z } from 'zod'
import {
  ENTERPRISE_KEYWORD_MAX_LENGTH,
  ENTERPRISE_MAX_HASHTAGS,
  ENTERPRISE_MAX_KEYWORDS,
  ENTERPRISE_MAX_PRODUCTS,
  ENTERPRISE_NAME_MAX_LENGTH,
  type EnterpriseProfileContent,
  EnterpriseProfileContentSchema,
  INTEL_MAX_HASHTAG_LENGTH,
  normalizeHashtag,
  PersonaConfidence,
} from '@knowframe/shared'
import { cleanTextList, clipText, EnterpriseOutputError } from '../enterprise-output'
import { isSameSite } from './enterprise-website'

const looseList = z.array(z.unknown()).catch([])

const RawProfileSchema = z.object({
  name: z.unknown().optional(),
  summary: z.unknown().optional(),
  industry: z.unknown().optional(),
  products: looseList,
  applications: z.unknown().optional(),
  targetCustomers: z.unknown().optional(),
  sellingPoints: z.unknown().optional(),
  markets: z.unknown().optional(),
  keywords: z.unknown().optional(),
  hashtags: looseList,
  wantedContent: z.unknown().optional(),
  excludedContent: z.unknown().optional(),
  confidence: z.enum(PersonaConfidence).catch(PersonaConfidence.LOW),
  evidence: looseList,
})

const RawItemSchema = z.record(z.string(), z.unknown())

function cleanProducts(items: unknown[]): EnterpriseProfileContent['products'] {
  const seen = new Set<string>()
  const products: EnterpriseProfileContent['products'] = []
  for (const item of items) {
    const parsed = RawItemSchema.safeParse(item)
    if (!parsed.success) continue
    const name = clipText(parsed.data.name, 100)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    products.push({
      name,
      category: clipText(parsed.data.category, 100) || name,
      description: clipText(parsed.data.description, 500),
    })
  }
  return products.slice(0, ENTERPRISE_MAX_PRODUCTS)
}

export function cleanHashtags(items: readonly unknown[]): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of items) {
    const tag = typeof item === 'string' ? normalizeHashtag(item) : null
    if (!tag || tag.length > INTEL_MAX_HASHTAG_LENGTH || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    tags.push(tag)
  }
  return tags.slice(0, ENTERPRISE_MAX_HASHTAGS)
}

function cleanEvidence(items: unknown[], host: string): EnterpriseProfileContent['evidence'] {
  const seen = new Set<string>()
  const evidence: EnterpriseProfileContent['evidence'] = []
  for (const item of items) {
    const parsed = RawItemSchema.safeParse(item)
    if (!parsed.success || typeof parsed.data.url !== 'string') continue
    const url = parsed.data.url.trim()
    if (!isSameSite(url, host) || seen.has(url)) continue
    seen.add(url)
    evidence.push({ url, note: clipText(parsed.data.note, 300) || '（Agent 未说明）' })
  }
  return evidence.slice(0, 10)
}

export function normalizeEnterpriseProfile(raw: unknown, host: string): EnterpriseProfileContent {
  const parsed = RawProfileSchema.safeParse(raw)
  if (!parsed.success) throw new EnterpriseOutputError('企业画像不是 JSON 对象')
  const draft = parsed.data
  const candidate: EnterpriseProfileContent = {
    name: clipText(draft.name, ENTERPRISE_NAME_MAX_LENGTH),
    summary: clipText(draft.summary, 1000),
    industry: clipText(draft.industry, 100),
    products: cleanProducts(draft.products),
    applications: cleanTextList(draft.applications, 100, 20),
    targetCustomers: cleanTextList(draft.targetCustomers, 200, 10),
    sellingPoints: cleanTextList(draft.sellingPoints, 200, 10),
    markets: cleanTextList(draft.markets, 50, 10),
    keywords: cleanTextList(draft.keywords, ENTERPRISE_KEYWORD_MAX_LENGTH, ENTERPRISE_MAX_KEYWORDS),
    hashtags: cleanHashtags(draft.hashtags),
    wantedContent: cleanTextList(draft.wantedContent, 200, 10),
    excludedContent: cleanTextList(draft.excludedContent, 200, 10),
    confidence: draft.confidence,
    evidence: cleanEvidence(draft.evidence, host),
  }
  if (candidate.evidence.length === 0) {
    throw new EnterpriseOutputError('企业画像没有引用该官网的页面作为依据')
  }
  const result = EnterpriseProfileContentSchema.safeParse(candidate)
  if (!result.success) {
    throw new EnterpriseOutputError(`企业画像不完整：${z.prettifyError(result.error)}`)
  }
  return result.data
}
