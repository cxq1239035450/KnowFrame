/**
 * @file 创作助手草稿视图纯函数
 * @description 把生成任务的草稿与本任务图片转换为创作助手使用的精简结构：图片 id 一律换成别名（普通参考图 R{seq}、素材拓展生成图 M{seq}、首帧图 F、已确认三视图 V），分镜带从 1 开始的编号、时间与配图别名；把镜头计划汇总为新生成、复用的段数与计费秒数；把审核结论整理为分维度的意见；并生成提示词中的任务要点、草稿摘要与图片清单。输出中不包含图片 id、存储位置或图片地址。
 */
import {
  SCORECARD_VERDICT_LABELS,
  type VideoClipPlan,
  VideoClipPlanAction,
  type VideoGeneration,
  type VideoReferenceOrigin,
  VideoReferenceRole,
  type VideoResourceKind,
  type VideoShot,
  videoImageAlias,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'

export interface AliasImageRow {
  id: string
  role: VideoReferenceRole
  origin: VideoReferenceOrigin | null
  seq: number
  name: string | null
}

/** 图片 id → 别名；被替换前的旧首帧图不会出现在这里（替换时已删除） */
export function imageAliasMap(rows: readonly AliasImageRow[]): Map<string, string> {
  return new Map(rows.map(row => [row.id, videoImageAlias(row)]))
}

export interface AssistantShotImage {
  /** 图片已删除时为 null */
  alias: string | null
  name: string
  kind: VideoResourceKind
}

export interface AssistantShot {
  /** 从 1 开始，与审核意见中的 S1、S2 一致 */
  number: number
  startSec: number
  endSec: number
  visual: string
  caption: string
  images?: AssistantShotImage[]
  startNewGroup?: true
  /** 段首承接方式；指定关键帧时只给出别名或说明，不给 id */
  entryGuide?: string
  omitProductSheet?: true
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function toAssistantShot(
  shot: VideoShot,
  index: number,
  aliases: ReadonlyMap<string, string>,
): AssistantShot {
  const images = shot.resources?.map(resource => ({
    alias: aliases.get(resource.imageId) ?? null,
    name: resource.name,
    kind: resource.kind,
  }))
  return {
    number: index + 1,
    startSec: shot.startSec,
    endSec: shot.endSec,
    visual: shot.visual,
    caption: shot.caption,
    ...(images?.length && { images }),
    ...(shot.startNewGroup && { startNewGroup: true as const }),
    ...(shot.entryGuide && {
      entryGuide: UUID_PATTERN.test(shot.entryGuide)
        ? (aliases.get(shot.entryGuide) ?? '指定关键帧')
        : shot.entryGuide,
    }),
    ...(shot.omitProductSheet && { omitProductSheet: true as const }),
  }
}

/** 按编号挑选镜头；不指定时取前 limit 镜。超出范围的编号单独返回，交给模型核对 */
export function pickShots(
  shots: readonly VideoShot[],
  aliases: ReadonlyMap<string, string>,
  limit: number,
  numbers?: readonly number[],
): { shots: AssistantShot[]; missing: number[] } {
  if (!numbers) {
    return {
      shots: shots.slice(0, limit).map((s, i) => toAssistantShot(s, i, aliases)),
      missing: [],
    }
  }
  const picked: AssistantShot[] = []
  const missing: number[] = []
  for (const number of [...new Set(numbers)].sort((a, b) => a - b)) {
    const shot = shots[number - 1]
    if (shot) picked.push(toAssistantShot(shot, number - 1, aliases))
    else missing.push(number)
  }
  return { shots: picked, missing }
}

/** 镜头使用了哪些图片：别名 → 镜头编号 */
export function shotsByAlias(
  shots: readonly VideoShot[],
  aliases: ReadonlyMap<string, string>,
): Map<string, number[]> {
  const usage = new Map<string, number[]>()
  shots.forEach((shot, index) => {
    for (const alias of new Set(
      (shot.resources ?? []).flatMap(item => aliases.get(item.imageId) ?? []),
    )) {
      usage.set(alias, [...(usage.get(alias) ?? []), index + 1])
    }
  })
  return usage
}

const excerpt = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  const chars = Array.from(flat)
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : flat
}

const seconds = (value: number): string => `${Number(value.toFixed(2))}`

function describeImages(images: readonly AssistantShotImage[] | undefined): string {
  if (!images?.length) return '无'
  return images.map(image => `${image.alias ?? '（图片已删除）'} ${image.name}`).join('、')
}

/** 提示词中的草稿摘要：每个镜头一行，超出 detailLimit 的镜头只列编号与时间，再往后只给出数量 */
export function draftSummaryLines(
  shots: readonly VideoShot[],
  aliases: ReadonlyMap<string, string>,
  detailLimit = 40,
  outlineLimit = 120,
): string[] {
  if (!shots.length) return ['- 还没有分镜']
  const lines = shots.slice(0, detailLimit).map((shot, index) => {
    const view = toAssistantShot(shot, index, aliases)
    return `- S${view.number} ${seconds(view.startSec)}–${seconds(view.endSec)}s｜画面：${excerpt(view.visual, 80)}｜字幕：${view.caption ? excerpt(view.caption, 60) : '无'}｜配图：${describeImages(view.images)}`
  })
  const outline = shots.slice(detailLimit, outlineLimit)
  if (outline.length) {
    lines.push(
      `- 以下镜头只列时间：${outline
        .map(
          (shot, index) =>
            `S${detailLimit + index + 1} ${seconds(shot.startSec)}–${seconds(shot.endSec)}s`,
        )
        .join('，')}`,
    )
  }
  if (shots.length > outlineLimit) {
    lines.push(`- 另有 ${shots.length - outlineLimit} 镜未列出，需要时用 get_video_draft 查看`)
  }
  return lines
}

/** 提示词中的任务要点 */
export function briefLines(generation: VideoGeneration): string[] {
  const trade = generation.trade
  return [
    `- 标题：${generation.title ?? '未生成'}`,
    `- 原始文案：${generation.inputText ? excerpt(generation.inputText, 300) : '无'}`,
    `- 时长 ${generation.durationSec} 秒，画幅 ${generation.aspectRatio}，投放位置 ${generation.placement}，市场 ${generation.market}，输出语言 ${generation.outputLanguage}`,
    `- 内容风格：${generation.contentStyle ?? '未指定'}；画面风格：${generation.visualStyle ?? '未指定'}`,
    ...(trade
      ? [
          `- 外贸预设：${trade.presetId}（方向 ${trade.contentDirection}，形式 ${trade.primaryFormat}，节奏 ${trade.pace}，语气 ${trade.tone}，运镜 ${trade.cameraMotion}）；目标采购商：${trade.targetBuyer ?? '未填写'}；核心信息：${trade.coreMessage ?? '未填写'}`,
        ]
      : []),
    ...(generation.characters?.length
      ? [`- 角色卡：${generation.characters.map(item => item.name).join('、')}`]
      : []),
    `- 任务状态：${generation.status}${generation.running ? '（执行中，不能修改草稿）' : ''}；草稿版本 ${generation.draftRevision ?? 0}`,
  ]
}

export interface AssistantImageLine {
  alias: string
  name: string | null
  source: string
}

/** 提示词中的图片清单：只有别名、名称与来源，描述由工具按需读取 */
export function imageLines(images: readonly AssistantImageLine[]): string[] {
  if (!images.length) return ['- 本任务还没有图片']
  return images.map(
    image => `- ${image.alias}${image.name ? ` “${image.name}”` : ''}（${image.source}）`,
  )
}

export interface AssistantReview {
  status: string
  running: boolean
  /** 审核结论是否对应当前的草稿与素材 */
  current: boolean
  /** 审核后已按意见定向优化过的部分 */
  revisedTarget?: string
  verdict?: string
  score?: number
  reviewedAt?: string
  summary?: string
  dimensions?: Array<{ key: string; label: string; score: number; comment: string }>
  issues?: Array<{ type: string; severity: string; ref: string | null; description: string }>
  error?: string
}

export function toAssistantReview(generation: VideoGeneration): AssistantReview {
  const review = generation.scriptReview
  const card = review.scorecard
  return {
    status: review.status,
    running: review.running,
    current: generation.productionReviewCurrent === true,
    ...(generation.revisedTarget && { revisedTarget: generation.revisedTarget }),
    ...(card && {
      verdict: SCORECARD_VERDICT_LABELS[card.verdict],
      score: card.score,
      reviewedAt: card.reviewedAt,
      summary: card.summary,
      dimensions: card.dimensions.map(({ key, label, score, comment }) => ({
        key,
        label,
        score,
        comment,
      })),
      issues: card.issues.map(({ type, severity, ref, description }) => ({
        type,
        severity,
        ref,
        description,
      })),
    }),
    ...(review.error && { error: review.error }),
  }
}

/** 提示词中的审核意见摘要 */
export function reviewLines(review: AssistantReview): string[] {
  if (review.verdict === undefined) {
    return [
      `- 还没有审核结论（状态 ${review.status}${review.running ? '，审核中' : ''}${review.error ? `，失败原因：${excerpt(review.error, 120)}` : ''}）`,
    ]
  }
  return [
    `- 结论：${review.verdict}，${review.score} 分；${review.current ? '对应当前草稿' : '草稿或素材已在审核后改动，结论已失效，生成前需要重新审核'}`,
    ...(review.dimensions ?? []).map(
      item => `- ${item.label} ${item.score}/10：${excerpt(item.comment, 160)}`,
    ),
    ...(review.issues ?? [])
      .slice(0, 12)
      .map(
        item =>
          `- 问题［${item.severity}］${item.ref ? `${item.ref} ` : ''}${item.type}：${excerpt(item.description, 160)}`,
      ),
  ]
}

export interface AssistantClipPlan {
  segments: number
  totalSeconds: number
  /** 本次会新提交付费生成的段数与秒数（新生成与重做） */
  newSegments: number
  newSeconds: number
  reusedSegments: number
  reusedSeconds: number
  /** 上次失败、仍在执行或结果待核对的段数，默认不会重新付费生成 */
  failedSegments: number
  resumingSegments: number
  unknownSegments: number
  maxNewSeconds?: number
  items: Array<{ shots: string; durationSec: number; action: string }>
}

function shotRange(item: { shotIndex: number; shotEndIndex?: number }): string {
  if (item.shotIndex === WHOLE_VIDEO_SHOT_INDEX) return '整段'
  const first = item.shotIndex + 1
  return item.shotEndIndex === undefined ? `S${first}` : `S${first}–S${item.shotEndIndex + 1}`
}

export function summarizeClipPlan(plan: VideoClipPlan): AssistantClipPlan {
  const sum = (actions: readonly VideoClipPlanAction[]) => {
    const items = plan.items.filter(item => actions.includes(item.action))
    return {
      count: items.length,
      seconds: Number(items.reduce((total, item) => total + item.durationSec, 0).toFixed(2)),
    }
  }
  const fresh = sum([VideoClipPlanAction.CREATE, VideoClipPlanAction.REDO])
  const reused = sum([VideoClipPlanAction.REUSE])
  return {
    segments: plan.items.length,
    totalSeconds: sum(Object.values(VideoClipPlanAction)).seconds,
    newSegments: fresh.count,
    newSeconds: fresh.seconds,
    reusedSegments: reused.count,
    reusedSeconds: reused.seconds,
    failedSegments: sum([VideoClipPlanAction.FAILED]).count,
    resumingSegments: sum([VideoClipPlanAction.RESUME]).count,
    unknownSegments: sum([VideoClipPlanAction.UNKNOWN]).count,
    ...(plan.maxNewSeconds !== undefined && { maxNewSeconds: plan.maxNewSeconds }),
    items: plan.items.map(item => ({
      shots: shotRange(item),
      durationSec: item.durationSec,
      action: item.action,
    })),
  }
}

export const REFERENCE_ROLE_LABELS: Record<VideoReferenceRole, string> = {
  [VideoReferenceRole.FIRST_FRAME]: '首帧图',
  [VideoReferenceRole.REFERENCE]: '参考图',
}
