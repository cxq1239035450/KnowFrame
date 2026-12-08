/**
 * @file 爆款规律总结规范化
 * @description 纯函数：把 Agent 返回的爆款规律总结规整为符合 SocialTrendSummarySchema 的结构——文字去空白并按上限截断、列表去空去重并截取上限条数、Hashtag 规范化为 #正文 并忽略大小写去重、版位说明只保留批次的版位（每个版位一条）、依据只保留提供给 Agent 的内容链接（按归一化链接比对并替换为原链接）、无效的置信度按 low 处理，并写入服务端统计的 topContentTags。仍不可用（如没有概述、选题方向、钩子规律或依据）时抛出 TrendSummaryError。
 */
import { z } from 'zod'
import {
  INTEL_MAX_HASHTAG_LENGTH,
  normalizeHashtag,
  PersonaConfidence,
  type SocialPlacement,
  type SocialTrendSummary,
  SocialTrendSummarySchema,
} from '@knowframe/shared'
import { clipText } from '../social/social-normalize'
import { normalizeSocialUrl } from '../social/social-url'

export class TrendSummaryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TrendSummaryError'
  }
}

const UNEXPLAINED_EVIDENCE = '（Agent 未说明）'

const looseList = z.array(z.unknown()).catch([])

const RawSummarySchema = z.object({
  summary: z.unknown(),
  topicDirections: looseList,
  hookPatterns: looseList,
  copywritingTips: looseList,
  hashtagSuggestions: looseList,
  postingTimeObservations: looseList,
  placementNotes: looseList,
  evidence: looseList,
  caveats: looseList,
  confidence: z.enum(PersonaConfidence).catch(PersonaConfidence.LOW),
})

const RawNoteSchema = z.object({ placement: z.string(), note: z.unknown() })
const RawEvidenceSchema = z.object({ url: z.string(), note: z.unknown() })

function cleanList(items: unknown[], maxChars: number, maxItems: number): string[] {
  return [...new Set(items.map(item => clipText(item, maxChars)).filter(Boolean))].slice(
    0,
    maxItems,
  )
}

function cleanHashtags(items: unknown[], maxItems: number): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of items) {
    if (typeof item !== 'string') continue
    const tag = normalizeHashtag(item)
    if (!tag || tag.length > INTEL_MAX_HASHTAG_LENGTH || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    tags.push(tag)
  }
  return tags.slice(0, maxItems)
}

function cleanPlacementNotes(
  items: unknown[],
  placements: readonly SocialPlacement[],
): SocialTrendSummary['placementNotes'] {
  const allowed = new Set<string>(placements)
  const notes = new Map<SocialPlacement, string>()
  for (const item of items) {
    const parsed = RawNoteSchema.safeParse(item)
    if (!parsed.success || !allowed.has(parsed.data.placement)) continue
    const placement = parsed.data.placement as SocialPlacement
    const note = clipText(parsed.data.note, 300)
    if (note && !notes.has(placement)) notes.set(placement, note)
  }
  return [...notes.entries()].map(([placement, note]) => ({ placement, note }))
}

function cleanEvidence(
  items: unknown[],
  allowedUrls: readonly string[],
): SocialTrendSummary['evidence'] {
  const allowed = new Map<string, string>()
  for (const url of allowedUrls) allowed.set(normalizeSocialUrl(url) ?? url, url)
  const seen = new Set<string>()
  const evidence: SocialTrendSummary['evidence'] = []
  for (const item of items) {
    const parsed = RawEvidenceSchema.safeParse(item)
    if (!parsed.success) continue
    const url = allowed.get(normalizeSocialUrl(parsed.data.url) ?? parsed.data.url.trim())
    if (!url || seen.has(url)) continue
    seen.add(url)
    evidence.push({ url, note: clipText(parsed.data.note, 300) || UNEXPLAINED_EVIDENCE })
  }
  return evidence.slice(0, 10)
}

export interface TrendSummaryScope {
  allowedUrls: readonly string[]
  placements: readonly SocialPlacement[]
  topContentTags: SocialTrendSummary['topContentTags']
}

export function normalizeTrendSummary(raw: unknown, scope: TrendSummaryScope): SocialTrendSummary {
  const parsed = RawSummarySchema.safeParse(raw)
  if (!parsed.success) throw new TrendSummaryError('爆款规律总结不是 JSON 对象')
  const draft = parsed.data
  const candidate: SocialTrendSummary = {
    summary: clipText(draft.summary, 1000),
    topicDirections: cleanList(draft.topicDirections, 200, 10),
    hookPatterns: cleanList(draft.hookPatterns, 200, 10),
    topContentTags: scope.topContentTags,
    copywritingTips: cleanList(draft.copywritingTips, 200, 10),
    hashtagSuggestions: cleanHashtags(draft.hashtagSuggestions, 15),
    postingTimeObservations: cleanList(draft.postingTimeObservations, 200, 5),
    placementNotes: cleanPlacementNotes(draft.placementNotes, scope.placements),
    evidence: cleanEvidence(draft.evidence, scope.allowedUrls),
    caveats: cleanList(draft.caveats, 300, 5),
    confidence: draft.confidence,
  }
  const result = SocialTrendSummarySchema.safeParse(candidate)
  if (!result.success) {
    throw new TrendSummaryError(`爆款规律总结不完整：${z.prettifyError(result.error)}`)
  }
  return result.data
}
