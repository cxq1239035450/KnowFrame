/**
 * @file 视频分析结果规范化
 * @description 纯函数：把 Agent 返回的分析结果规整为符合共享 schema 的结构——文字去空白并按上限截断、列表去空并截取上限条数；剧本结构段落与分镜镜头的时间码钳制到 [0, 时长]、按开始时间排序并丢弃无效项；未出现产品时清空名称、品类与卖点；运镜维度必须有结论，手法去掉空项；补充维度只保留分析时选择的维度（每个维度一条，按固定顺序，突出程度无法识别时视为一般）；标签去掉 #、去重并截取上限个数。最后用 VideoAnalysisResultSchema（运镜必填）校验，不可用时抛出 AnalysisResultError。另提供读取数据库中已保存结果的函数，为早期结果补齐运镜与补充维度的默认值。
 */
import { z } from 'zod'
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  AspectProminence,
  type StoredVideoAnalysisResult,
  VIDEO_ANALYSIS_MAX_SEGMENTS,
  VIDEO_ANALYSIS_MAX_SHOTS,
  VIDEO_ANALYSIS_TAG_MAX_LENGTH,
  VIDEO_ANALYSIS_TAGS_MAX,
  VideoAnalysisAspect,
  type VideoAnalysisAspectInsight,
  type VideoAnalysisCameraWork,
  VideoAnalysisCameraWorkSchema,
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
const MAX_ASPECT_POINTS = 8
const MAX_CAMERA_TECHNIQUES = 10
const UNLABELED_PURPOSE = '未标注'
const UNKNOWN_SHOT_FIELD = '无法判断'
const UNKNOWN_FROM_FRAMES = '无法从关键帧判断'

/** 新分析的结果必须有运镜维度；共享 schema 中可为 null 只是为了兼容早期结果 */
const FreshResultSchema = VideoAnalysisResultSchema.extend({
  cameraWork: VideoAnalysisCameraWorkSchema,
})

const AspectSchema = z.enum(VideoAnalysisAspect)
const ProminenceSchema = z.enum(AspectProminence).catch(AspectProminence.MEDIUM)

const looseList = z.array(z.unknown()).catch([])
const looseObject = z.record(z.string(), z.unknown()).catch({})

// Agent 输出不可信：字段缺失或类型不对时按空值处理，再由共享 schema 判断是否可用
const RawResultSchema = z.object({
  summary: z.unknown(),
  product: looseObject,
  script: looseObject,
  storyboard: looseObject,
  cameraWork: looseObject,
  aspects: looseList,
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

function cleanList(items: unknown, max: number, maxItems = MAX_LIST_ITEMS): string[] {
  return asList(items)
    .map(item => cleanText(item, max))
    .filter(Boolean)
    .slice(0, maxItems)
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

export function normalizeCameraWork(raw: Record<string, unknown>): VideoAnalysisCameraWork {
  const summary = cleanText(raw.summary, 2000)
  const techniques = asList(raw.techniques)
    .map(item => looseObject.parse(item))
    .map(item => ({ name: cleanText(item.name, 50), usage: cleanText(item.usage, 500) }))
    .filter(item => item.name && item.usage)
    .slice(0, MAX_CAMERA_TECHNIQUES)
  return { summary, shooting: cleanText(raw.shooting, 1000) || UNKNOWN_FROM_FRAMES, techniques }
}

/** 只保留分析时选择的维度，每个维度取第一条有结论的结果，按固定顺序排列 */
export function normalizeAspects(
  items: unknown,
  selected: readonly VideoAnalysisAspect[],
): VideoAnalysisAspectInsight[] {
  const byAspect = new Map<VideoAnalysisAspect, VideoAnalysisAspectInsight>()
  for (const item of asList(items).map(value => looseObject.parse(value))) {
    const aspect = AspectSchema.safeParse(item.aspect)
    const summary = cleanText(item.summary, 1000)
    if (!aspect.success || !selected.includes(aspect.data) || !summary) continue
    if (byAspect.has(aspect.data)) continue
    byAspect.set(aspect.data, {
      aspect: aspect.data,
      prominence: ProminenceSchema.parse(item.prominence),
      summary,
      points: cleanList(item.points, 300, MAX_ASPECT_POINTS),
    })
  }
  return ALL_VIDEO_ANALYSIS_ASPECTS.flatMap(aspect => {
    const insight = byAspect.get(aspect)
    return insight ? [insight] : []
  })
}

export function normalizeAnalysisResult(
  raw: unknown,
  durationSec: number | null,
  aspects: readonly VideoAnalysisAspect[] = ALL_VIDEO_ANALYSIS_ASPECTS,
): VideoAnalysisResult {
  const parsed = RawResultSchema.safeParse(raw)
  if (!parsed.success) throw new AnalysisResultError('分析结果不是 JSON 对象')
  const { product, script, storyboard, cameraWork, ...draft } = parsed.data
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
    cameraWork: normalizeCameraWork(cameraWork),
    storyboard: {
      shots: normalizeShots(storyboard.shots, durationSec),
      style: cleanText(storyboard.style, 2000),
      audio: cleanText(storyboard.audio, 2000),
      pacing: cleanText(storyboard.pacing, 2000),
    },
    aspects: normalizeAspects(draft.aspects, aspects),
    tags: normalizeTags(draft.tags),
    takeaways: cleanList(draft.takeaways, 500),
    risks: cleanList(draft.risks, 500),
  }
  const result = FreshResultSchema.safeParse(candidate)
  if (!result.success) {
    throw new AnalysisResultError(`分析结果不完整：${z.prettifyError(result.error)}`)
  }
  return result.data
}

/** 读取数据库中保存的分析结果：补齐早期结果缺少的运镜与补充维度；结构已不兼容时返回 null */
export function readStoredResult(
  stored: StoredVideoAnalysisResult | null,
): VideoAnalysisResult | null {
  if (!stored) return null
  const parsed = VideoAnalysisResultSchema.safeParse(stored)
  return parsed.success ? parsed.data : null
}
