/**
 * @file 视频分析结果规范化
 * @description 纯函数：把 Agent 返回的分析结果规整为符合共享 schema 的结构——文字去空白并按上限截断、列表去空并截取上限条数；剧本结构段落与分镜镜头的时间码钳制到 [0, 时长]、按开始时间排序并丢弃无效项；未出现产品时清空名称、品类与卖点；标签去掉 #、去重并截取上限个数。最后用 VideoAnalysisResultSchema 校验，不可用时抛出 AnalysisResultError。
 */
import { z } from 'zod'
import {
  VIDEO_ANALYSIS_MAX_SEGMENTS,
  VIDEO_ANALYSIS_MAX_SHOTS,
  VIDEO_ANALYSIS_TAG_MAX_LENGTH,
  VIDEO_ANALYSIS_TAGS_MAX,
  type VideoAnalysisProduct,
  type VideoAnalysisResult,
  VideoAnalysisResultSchema,
  type VideoAnalysisSegment,
  type VideoAnalysisShot,
} from '@knowframe/shared'
import { cleanText } from '../studio/script-normalize'

export class AnalysisResultError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AnalysisResultError'
  }
}

const MAX_LIST_ITEMS = 10
const UNLABELED_PURPOSE = '未标注'
const UNKNOWN_SHOT_FIELD = '无法判断'

const looseList = z.array(z.unknown()).catch([])
const looseObject = z.record(z.string(), z.unknown()).catch({})

// Agent 输出不可信：字段缺失或类型不对时按空值处理，再由共享 schema 判断是否可用
const RawResultSchema = z.object({
  summary: z.unknown(),
  product: looseObject,
  script: looseObject,
  storyboard: looseObject,
  tags: looseList,
  takeaways: looseList,
  risks: looseList,
})

const RawTimeRangeSchema = z.looseObject({
  startSec: z.coerce.number().catch(Number.NaN),
  endSec: z.coerce.number().catch(Number.NaN),
})

const round1 = (value: number): number => Math.round(value * 10) / 10

const asList = (value: unknown): unknown[] => looseList.parse(value)

const nullableText = (value: unknown, max: number): string | null => cleanText(value, max) || null

function cleanList(items: unknown, max: number): string[] {
  return asList(items)
    .map(item => cleanText(item, max))
    .filter(Boolean)
    .slice(0, MAX_LIST_ITEMS)
}

/** 解析时间范围并钳制到 [0, 时长]，丢弃非法与零时长的条目，按开始时间排序 */
function normalizeTimed<T extends { startSec: number; endSec: number }>(
  items: unknown,
  durationSec: number | null,
  build: (item: Record<string, unknown>, range: { startSec: number; endSec: number }) => T | null,
  max: number,
): T[] {
  const clamp = (value: number): number =>
    round1(durationSec ? Math.min(Math.max(value, 0), durationSec) : Math.max(value, 0))
  return asList(items)
    .map(item => RawTimeRangeSchema.safeParse(item))
    .flatMap(result => (result.success ? [result.data] : []))
    .filter(item => Number.isFinite(item.startSec) && Number.isFinite(item.endSec))
    .map(item => build(item, { startSec: clamp(item.startSec), endSec: clamp(item.endSec) }))
    .filter((item): item is T => item !== null && item.endSec > item.startSec)
    .sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec)
    .slice(0, max)
}

export function normalizeSegments(
  segments: unknown,
  durationSec: number | null,
): VideoAnalysisSegment[] {
  return normalizeTimed(
    segments,
    durationSec,
    (item, range) => {
      const description = cleanText(item.description, 1000)
      if (!description) return null
      return { ...range, purpose: cleanText(item.purpose, 200) || UNLABELED_PURPOSE, description }
    },
    VIDEO_ANALYSIS_MAX_SEGMENTS,
  )
}

export function normalizeShots(shots: unknown, durationSec: number | null): VideoAnalysisShot[] {
  return normalizeTimed(
    shots,
    durationSec,
    (item, range) => {
      const visual = cleanText(item.visual, 500)
      if (!visual) return null
      return {
        ...range,
        shotSize: cleanText(item.shotSize, 50) || UNKNOWN_SHOT_FIELD,
        camera: cleanText(item.camera, 100) || UNKNOWN_SHOT_FIELD,
        visual,
        caption: nullableText(item.caption, 500),
        transition: nullableText(item.transition, 100),
      }
    },
    VIDEO_ANALYSIS_MAX_SHOTS,
  )
}

/** 去掉 # 与空白后去重，超长截断，最多保留上限个数；数量不足由共享 schema 拒绝 */
export function normalizeTags(tags: unknown): string[] {
  const seen = new Set<string>()
  for (const tag of asList(tags)) {
    const cleaned = cleanText(typeof tag === 'string' ? tag.replace(/^#+/, '') : tag, Infinity)
      .replace(/\s+/g, ' ')
      .slice(0, VIDEO_ANALYSIS_TAG_MAX_LENGTH)
      .trim()
    if (cleaned) seen.add(cleaned)
  }
  return [...seen].slice(0, VIDEO_ANALYSIS_TAGS_MAX)
}

function normalizeProduct(raw: Record<string, unknown>): VideoAnalysisProduct {
  const name = nullableText(raw.name, 200)
  const present = typeof raw.present === 'boolean' ? raw.present : name !== null
  return {
    present,
    name: present ? name : null,
    category: present ? nullableText(raw.category, 200) : null,
    sellingPoints: present ? cleanList(raw.sellingPoints, 300) : [],
    presentation: cleanText(raw.presentation, 1000),
    scenarios: cleanText(raw.scenarios, 1000),
    audience: cleanText(raw.audience, 1000),
  }
}

export function normalizeAnalysisResult(
  raw: unknown,
  durationSec: number | null,
): VideoAnalysisResult {
  const parsed = RawResultSchema.safeParse(raw)
  if (!parsed.success) throw new AnalysisResultError('分析结果不是 JSON 对象')
  const { product, script, storyboard, ...draft } = parsed.data
  const hook = looseObject.parse(script.hook)
  const candidate = {
    summary: cleanText(draft.summary, 2000),
    product: normalizeProduct(product),
    script: {
      theme: cleanText(script.theme, 1000),
      hook: {
        description: cleanText(hook.description, 1000),
        techniques: cleanList(hook.techniques, 200),
      },
      structure: normalizeSegments(script.structure, durationSec),
      copywriting: cleanText(script.copywriting, 2000),
      callToAction: nullableText(script.callToAction, 500),
    },
    storyboard: {
      shots: normalizeShots(storyboard.shots, durationSec),
      style: cleanText(storyboard.style, 2000),
      audio: cleanText(storyboard.audio, 2000),
      pacing: cleanText(storyboard.pacing, 2000),
    },
    tags: normalizeTags(draft.tags),
    takeaways: cleanList(draft.takeaways, 500),
    risks: cleanList(draft.risks, 500),
  }
  const result = VideoAnalysisResultSchema.safeParse(candidate)
  if (!result.success) {
    throw new AnalysisResultError(`分析结果不完整：${z.prettifyError(result.error)}`)
  }
  return result.data
}
