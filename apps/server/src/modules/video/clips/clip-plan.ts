/**
 * @file 镜头素材生成计划
 * @description 送审、预估与执行共用分段、配图与长度校验，上限取自镜头生成服务声明的能力（默认 HappyWan）。智能分组按段内时间编排每个镜头，每组一次生成，首帧优先作用于第一组。兼容逐镜头和整段生成。校验默认在第一个问题处抛出；生成前预检传入收集函数时逐项记录问题（附涉及的分镜）并继续检查，不抛出。
 */
import {
  VideoClipGuideMode,
  VideoContinuation,
  VideoClipSplitMode,
  videoClipSegments,
  videoSegmentLabel,
  type VideoClipSegment,
  type VideoAspectRatio,
  type VideoShot,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import {
  HAPPYWAN_CAPABILITIES,
  type VideoGenCapabilities,
  type VideoGenImageRef,
  type VideoGenInput,
} from '@integrations/video-gen/video-gen.port'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import {
  describeShotResources,
  hasBoundResources,
  invalidResourceMessage,
  invalidResourceShots,
  segmentImages,
} from './shot-resources'
import { continuityPrompt, segmentTimeRange } from './smart-segments'

export type ClipImageRef = VideoGenImageRef

export function paddedImageKey(generationId: string, ref: ClipImageRef): string {
  return `video-studio/clip-inputs/${generationId}/${ref.sha256}.${ref.extension}`
}

const MIN_SEGMENT_SEC = 2
export const CLIP_AUDIO_PROMPT =
  '声音：生成与画面匹配的真实环境声和动作音效，不要旁白或人声解说，不要背景音乐。'

/** 由存储 key 与内容哈希组成快照中的图片；扩展名或哈希不合规时返回 null */
export function imageRefOf(storageKey: string, digest: string | null): ClipImageRef | null {
  const extension = storageKey.slice(storageKey.lastIndexOf('.') + 1)
  if (!digest || !/^[a-f0-9]{64}$/.test(digest)) return null
  if (extension !== 'png' && extension !== 'jpg' && extension !== 'webp') return null
  return { key: storageKey, sha256: digest, extension }
}

/** ID 与普通参考图按上传顺序一一对应，仅在内部用于校验及计算图号。 */
export interface ClipReferenceImages {
  firstFrame?: ClipImageRef
  firstFrameId?: string
  references: ClipImageRef[]
  referenceIds?: string[]
}

export interface ClipPlanAssets extends ClipReferenceImages {
  /** 已确认的三视图设定图；已跳过三视图的任务为空 */
  sheet?: ClipImageRef
}

export interface ClipPlanInput {
  shots: VideoShot[]
  videoPrompt: string
  negativePrompt: string | null
  aspectRatio: VideoAspectRatio
  splitMode: VideoClipSplitMode
  guideMode: VideoClipGuideMode
  /** 是否让模型生成画面原生声音 */
  audio: boolean
  /** 不提供时只校验时长与提示词，不配图（用于提交渲染前的预检） */
  assets?: ClipPlanAssets
  /** 镜头生成服务的能力上限；不提供时按 HappyWan */
  limits?: VideoGenCapabilities
}

const limitsOf = (input: ClipPlanInput): VideoGenCapabilities =>
  input.limits ?? HAPPYWAN_CAPABILITIES

/** 生成计划中的一个问题；shotIndices 为涉及的分镜下标（从 0 开始） */
export interface ClipPlanIssue {
  message: string
  shotIndices?: number[]
}

/** 默认实现直接抛出；预检传入收集函数时，调用方在报告后继续检查其余项 */
export type ClipPlanReport = (issue: ClipPlanIssue) => void

const throwIssue: ClipPlanReport = issue => {
  throw BusinessException.invalidState(issue.message)
}

function segmentShotIndices(
  segment: Pick<VideoClipSegment, 'shotIndex' | 'shotEndIndex'>,
  shotCount: number,
): number[] {
  if (segment.shotIndex === WHOLE_VIDEO_SHOT_INDEX)
    return Array.from({ length: shotCount }, (_, i) => i)
  const end = segment.shotEndIndex ?? segment.shotIndex
  return Array.from({ length: end - segment.shotIndex + 1 }, (_, i) => segment.shotIndex + i)
}

export interface PlannedClip extends Pick<VideoClipSegment, 'shotIndex' | 'shotEndIndex'> {
  input: VideoGenInput
  continuation?: VideoContinuation
}

type ReferenceRole = 'first' | 'sheet' | 'extra'

interface Segment extends Pick<VideoClipSegment, 'shotIndex' | 'shotEndIndex'> {
  durationSec: number
  body: string
  useSheet: boolean
  modelIds?: readonly string[]
}

function formatSec(value: number): string {
  return String(Math.round(value * 10) / 10)
}

function promptTail(input: ClipPlanInput): string[] {
  const negative = input.negativePrompt?.trim()
  return [
    input.videoPrompt.trim(),
    negative ? `Avoid: ${negative}` : '',
    input.audio ? CLIP_AUDIO_PROMPT : '',
  ]
}

function segmentUsesSheet(shots: readonly VideoShot[], assets?: ClipPlanAssets): boolean {
  return Boolean(assets?.sheet) && !shots.every(shot => shot.omitProductSheet)
}

function resourcePrompt(
  input: ClipPlanInput,
  shot: VideoShot,
  segmentIndex: number,
  useSheet: boolean,
  modelIds?: readonly string[],
  entryGuide?: string,
): string {
  if (!input.assets) return ''
  return describeShotResources(shot, segmentIndex, {
    referenceIds: input.assets.referenceIds,
    modelIds,
    hasFirstFrame: !!input.assets.firstFrame,
    hasSheet: useSheet,
    guideMode: input.guideMode,
    entryGuide,
  })
}

function perShotSegments(input: ClipPlanInput, report: ClipPlanReport): Segment[] {
  const hasResources = hasBoundResources(input.shots)
  return input.shots.map((shot, index) => {
    const useSheet = segmentUsesSheet([shot], input.assets)
    const modelIds = segmentImages([shot], input.assets?.referenceIds, hasResources)
    const duration = shot.endSec - shot.startSec
    const max = limitsOf(input).maxSegmentSec
    if (!Number.isFinite(duration) || duration <= 0 || duration > max) {
      report({
        message: `每个镜头必须大于 0 且不超过 ${max} 秒，请先拆分镜头`,
        shotIndices: [index],
      })
    }
    return {
      shotIndex: index,
      useSheet,
      modelIds,
      durationSec: Math.max(MIN_SEGMENT_SEC, Math.ceil(duration)),
      body: [
        shot.visual.trim(),
        resourcePrompt(input, shot, index, useSheet, modelIds, shot.entryGuide),
        ...promptTail(input),
      ]
        .filter(Boolean)
        .join('\n'),
    }
  })
}

function singleSegment(input: ClipPlanInput, report: ClipPlanReport): Segment {
  const first = input.shots[0] as VideoShot
  const last = input.shots[input.shots.length - 1] as VideoShot
  const duration = last.endSec - first.startSec
  const all = input.shots.map((_, i) => i)
  const max = limitsOf(input).maxSegmentSec
  if (!Number.isFinite(duration) || duration <= 0) {
    report({ message: '脚本时间轴无效，无法整段生成', shotIndices: all })
  } else if (duration > max) {
    report({ message: `整段时长超过 ${max} 秒，请改为逐镜头生成`, shotIndices: all })
  }
  const useSheet = segmentUsesSheet(input.shots, input.assets)
  const modelIds = segmentImages(
    input.shots,
    input.assets?.referenceIds,
    hasBoundResources(input.shots),
  )
  const timeline = input.shots.flatMap(shot => {
    const visual = shot.visual.trim() || shot.caption.trim()
    if (!visual) return []
    const start = formatSec(shot.startSec - first.startSec)
    const end = formatSec(shot.endSec - first.startSec)
    return [
      `${start}–${end} 秒：${visual}`,
      resourcePrompt(input, shot, 0, useSheet, modelIds),
    ].filter(Boolean)
  })
  return {
    shotIndex: WHOLE_VIDEO_SHOT_INDEX,
    useSheet,
    modelIds,
    durationSec: Math.max(MIN_SEGMENT_SEC, Math.ceil(duration)),
    body: [...timeline, ...promptTail(input)].filter(Boolean).join('\n'),
  }
}

function smartSegments(input: ClipPlanInput, report: ClipPlanReport): Segment[] {
  const groups = videoClipSegments(input.shots, VideoClipSplitMode.SMART)
  if (!groups.length) report({ message: '没有可生成的分镜组' })
  const hasResources = hasBoundResources(input.shots)
  const max = limitsOf(input).maxSegmentSec
  return groups.map((group, segmentIndex) => {
    const { shotIndex, shotEndIndex } = group
    const duration = Math.round((group.endSec - group.startSec) * 1000) / 1000
    if (!Number.isFinite(duration) || duration <= 0 || duration > max)
      report({
        message: `${videoSegmentLabel(group)}的时长必须大于 0 且不超过 ${max} 秒`,
        shotIndices: segmentShotIndices(group, input.shots.length),
      })
    const selected = input.shots.slice(shotIndex, (shotEndIndex ?? shotIndex) + 1)
    const useSheet = segmentUsesSheet(selected, input.assets)
    const modelIds = segmentImages(selected, input.assets?.referenceIds, hasResources)
    const timeline = selected.flatMap(shot => [
      `${segmentTimeRange(shot, group)}：${shot.visual.trim() || shot.caption.trim() || '保持当前画面和动作'}`,
      resourcePrompt(
        input,
        shot,
        segmentIndex,
        useSheet,
        modelIds,
        input.shots[shotIndex]?.entryGuide,
      ),
    ])
    return {
      shotIndex,
      useSheet,
      modelIds,
      ...(shotEndIndex !== undefined && { shotEndIndex }),
      durationSec: Math.max(MIN_SEGMENT_SEC, Math.ceil(duration)),
      body: [
        continuityPrompt(input.shots, group, input.videoPrompt),
        ...timeline,
        ...promptTail(input),
      ]
        .filter(Boolean)
        .join('\n'),
    }
  })
}

function buildSegments(input: ClipPlanInput, report: ClipPlanReport): Segment[] {
  if (input.splitMode === VideoClipSplitMode.SMART) return smartSegments(input, report)
  if (input.splitMode === VideoClipSplitMode.SINGLE) return [singleSegment(input, report)]
  return perShotSegments(input, report)
}

/** 按参考图顺序说明 图1、图2… 的用途，编号与 references 一一对应 */
export function describeReferences(roles: readonly ReferenceRole[]): string {
  const parts: string[] = []
  roles.forEach((role, index) => {
    const n = index + 1
    if (role === 'first') parts.push(`图${n} 是首帧画面，视频开头画面需与图${n}一致`)
    if (role === 'sheet') {
      parts.push(
        `图${n} 是产品三视图设定图（同一件产品的正面、侧面、背面并排），只用来确定产品外观，视频中的产品外观必须与之完全一致；画面中只出现一件产品，不要复刻设定图的并排排版和白底`,
      )
    }
  })
  const extras = roles.flatMap((role, index) => (role === 'extra' ? [index + 1] : []))
  if (extras.length === 1) parts.push(`图${extras[0]} 是补充参考图（产品细节或使用场景）`)
  if (extras.length > 1) {
    parts.push(`图${extras[0]}–图${extras[extras.length - 1]} 是补充参考图（产品细节或使用场景）`)
  }
  return parts.length ? `参考图说明：${parts.join('；')}。` : ''
}

function withReferences(
  segment: Segment,
  base: Omit<VideoGenInput, 'description' | 'durationSec'>,
  images: { role: ReferenceRole; ref: ClipImageRef }[],
): VideoGenInput {
  const description = [describeReferences(images.map(image => image.role)), segment.body]
    .filter(Boolean)
    .join('\n')
  return {
    ...base,
    description,
    durationSec: segment.durationSec,
    ...(images.length ? { references: images.map(image => image.ref) } : {}),
  }
}

export function planClipInputs(
  input: ClipPlanInput,
  report: ClipPlanReport = throwIssue,
): PlannedClip[] {
  if (!input.shots.length) {
    report({ message: '没有可生成的镜头' })
    return []
  }
  if (input.assets)
    for (const index of invalidResourceShots(input.shots, input.assets.referenceIds))
      report({ message: invalidResourceMessage(index), shotIndices: [index] })
  const segments = buildSegments(input, report)
  const { assets } = input
  if (assets && input.guideMode === VideoClipGuideMode.FIRST_FRAME && !assets.firstFrame) {
    report({ message: '首帧模式需要先上传首帧图' })
  }
  const limits = limitsOf(input)
  const base = { aspectRatio: input.aspectRatio, ...(input.audio ? { audio: true } : {}) }
  return segments.map((segment, index) => {
    const references =
      assets?.references.filter(
        (_, i) => !segment.modelIds || segment.modelIds.includes(assets.referenceIds?.[i] ?? ''),
      ) ?? []
    const shared = assets
      ? [
          ...(segment.useSheet && assets.sheet
            ? [{ role: 'sheet' as const, ref: assets.sheet }]
            : []),
          ...references.map(ref => ({ role: 'extra' as const, ref })),
        ]
      : []
    let clipInput: VideoGenInput
    const shotIndices = segmentShotIndices(segment, input.shots.length)
    const guide = input.shots[segment.shotIndex]?.entryGuide
    const continuation =
      guide === VideoContinuation.TAIL || guide === VideoContinuation.CONTEXT ? guide : undefined
    if (continuation && index === 0)
      report({ message: '首段没有上一段，请选择独立生成或指定关键帧', shotIndices })
    if (guide && !continuation) {
      const frame = assets?.references[assets.referenceIds?.indexOf(guide) ?? -1]
      if (assets && !frame)
        report({ message: '指定关键帧已失效，请重新选择本任务的参考图', shotIndices })
      clipInput = {
        ...base,
        durationSec: segment.durationSec,
        description: '从指定关键帧开始拍摄。\n' + segment.body,
        ...(frame && { firstFrame: frame }),
      }
    } else if (continuation === VideoContinuation.TAIL) {
      clipInput = {
        ...base,
        durationSec: segment.durationSec,
        description: '从上一段的末帧延续主体动作、位置和光线，避免重复上一段。\n' + segment.body,
      }
    } else if (continuation === VideoContinuation.CONTEXT) {
      if (shared.length >= 50) report({ message: '末帧参考需要预留一个参考图位置', shotIndices })
      clipInput = withReferences(segment, base, shared)
      clipInput.description +=
        '\n最后一张图是上一段的结束画面，用于延续主体与空间状态，可按分镜切换机位。'
    } else if (
      index === 0 &&
      assets?.firstFrame &&
      input.guideMode === VideoClipGuideMode.FIRST_FRAME
    ) {
      clipInput = {
        ...base,
        description: segment.body,
        durationSec: segment.durationSec,
        firstFrame: assets.firstFrame,
      }
    } else if (index === 0 && assets?.firstFrame) {
      clipInput = withReferences(segment, base, [
        { role: 'first', ref: assets.firstFrame },
        ...shared,
      ])
    } else {
      clipInput = withReferences(segment, base, shared)
    }
    if (clipInput.references && references.length > limits.maxReferences)
      report({
        message: `${videoSegmentLabel(segment)} 使用的参考图超过 ${limits.maxReferences} 张，请拆分镜头或减少绑定`,
        shotIndices,
      })
    if (!clipInput.description.trim()) report({ message: '镜头提示词不能为空', shotIndices })
    if (clipInput.description.length > limits.maxPromptChars) {
      const single = segment.shotIndex === WHOLE_VIDEO_SHOT_INDEX
      const label = videoSegmentLabel(segment)
      const alternative = single
        ? '，或改为逐镜头生成'
        : segment.shotEndIndex !== undefined
          ? '，或选择后续分镜「另起一段」'
          : ''
      report({
        message: `${label}的提示词含分镜、配图说明和全局提示词，共 ${clipInput.description.length} 字符，超过 ${limits.maxPromptChars} 字符上限。请缩短分镜或提示词${alternative}。`,
        shotIndices,
      })
    }
    return {
      shotIndex: segment.shotIndex,
      ...(segment.shotEndIndex !== undefined && { shotEndIndex: segment.shotEndIndex }),
      input: clipInput,
      ...(continuation && { continuation }),
    }
  })
}

/** 送审、预估及执行使用相同的分镜与配图设置，避免审核后才发现超限。 */
export function planGenerationClips(
  generation: VideoGenerationEntity,
  assets?: ClipPlanAssets,
  limits?: VideoGenCapabilities,
  report?: ClipPlanReport,
): PlannedClip[] {
  return planClipInputs(
    {
      shots: generation.shots,
      videoPrompt: generation.videoPrompt ?? '',
      negativePrompt: generation.negativePrompt,
      aspectRatio: generation.aspectRatio,
      splitMode: generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
      guideMode: generation.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
      audio: generation.clipAudio ?? false,
      assets,
      limits,
    },
    report,
  )
}

/** 按与送审、生成相同的规则列出全部问题，不抛出 */
export function collectGenerationClipIssues(
  generation: VideoGenerationEntity,
  assets?: ClipPlanAssets,
  limits?: VideoGenCapabilities,
): ClipPlanIssue[] {
  const issues: ClipPlanIssue[] = []
  planGenerationClips(generation, assets, limits, issue => issues.push(issue))
  return issues
}
