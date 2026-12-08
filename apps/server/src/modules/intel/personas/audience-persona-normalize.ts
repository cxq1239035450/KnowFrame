/**
 * @file 用户画像结果规范化
 * @description 纯函数：把 Agent 返回的用户画像规整为符合 AudiencePersonaProfileSchema 的结构——文字去空白并按上限截断、列表去空去重并截取上限条数、必填的描述项为空时写“无法判断”、无效的置信度按 low 处理；依据只保留提供给 Agent 的内容链接（按归一化链接比对并替换为原链接）。仍不可用（如没有概述或依据）时抛出 PersonaProfileError。
 */
import { z } from 'zod'
import {
  type AudiencePersonaProfile,
  AudiencePersonaProfileSchema,
  PersonaConfidence,
} from '@knowframe/shared'
import { clipText } from '../social/social-normalize'
import { normalizeSocialUrl } from '../social/social-url'

export class PersonaProfileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PersonaProfileError'
  }
}

export const UNKNOWN_TEXT = '无法判断'
const UNEXPLAINED_EVIDENCE = '（Agent 未说明）'

const looseList = z.array(z.unknown()).catch([])

const RawProfileSchema = z.object({
  summary: z.unknown(),
  ageRange: z.unknown(),
  genderSkew: z.unknown(),
  regions: looseList,
  languages: looseList,
  interests: looseList,
  painPoints: looseList,
  contentPreferences: looseList,
  hookPatterns: looseList,
  pacingPreferences: looseList,
  tone: z.unknown(),
  confidence: z.enum(PersonaConfidence).catch(PersonaConfidence.LOW),
  evidence: looseList,
  caveats: looseList,
})

const RawEvidenceSchema = z.object({ url: z.string(), note: z.unknown() })

function cleanList(items: unknown[], maxChars: number, maxItems: number): string[] {
  return [...new Set(items.map(item => clipText(item, maxChars)).filter(Boolean))].slice(
    0,
    maxItems,
  )
}

function cleanEvidence(
  items: unknown[],
  allowedUrls: readonly string[],
): AudiencePersonaProfile['evidence'] {
  const allowed = new Map<string, string>()
  for (const url of allowedUrls) allowed.set(normalizeSocialUrl(url) ?? url, url)
  const seen = new Set<string>()
  const evidence: AudiencePersonaProfile['evidence'] = []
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

export function normalizePersonaProfile(
  raw: unknown,
  allowedUrls: readonly string[],
): AudiencePersonaProfile {
  const parsed = RawProfileSchema.safeParse(raw)
  if (!parsed.success) throw new PersonaProfileError('用户画像不是 JSON 对象')
  const draft = parsed.data
  const candidate: AudiencePersonaProfile = {
    summary: clipText(draft.summary, 1000),
    ageRange: clipText(draft.ageRange, 50) || UNKNOWN_TEXT,
    genderSkew: clipText(draft.genderSkew, 100) || UNKNOWN_TEXT,
    regions: cleanList(draft.regions, 50, 10),
    languages: cleanList(draft.languages, 30, 10),
    interests: cleanList(draft.interests, 100, 15),
    painPoints: cleanList(draft.painPoints, 200, 10),
    contentPreferences: cleanList(draft.contentPreferences, 200, 10),
    hookPatterns: cleanList(draft.hookPatterns, 200, 10),
    pacingPreferences: cleanList(draft.pacingPreferences, 200, 10),
    tone: clipText(draft.tone, 200) || UNKNOWN_TEXT,
    confidence: draft.confidence,
    evidence: cleanEvidence(draft.evidence, allowedUrls),
    caveats: cleanList(draft.caveats, 300, 5),
  }
  const result = AudiencePersonaProfileSchema.safeParse(candidate)
  if (!result.success) {
    throw new PersonaProfileError(`用户画像不完整：${z.prettifyError(result.error)}`)
  }
  return result.data
}
