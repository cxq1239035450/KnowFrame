/**
 * @file 镜头素材生成计划
 * @description 纯函数：按任务选择的生成方式把脚本映射为 HappyWan 的生成段（逐镜头：每个镜头一段；整段：所有镜头写成时间轴提示词一次生成，记为 WHOLE_VIDEO_SHOT_INDEX），并按引导方式给每段配图——第一段在首帧模式下只带首帧图（图生视频），参考图模式下带 [首帧图?, 三视图设定图, ...参考图]；其余段带 [三视图设定图, ...参考图]（参考图生视频）。用到参考图时在提示词开头说明 图1、图2… 各自的用途，编号与图片顺序一致（设定图只用于确定外观，明确要求不要复刻其并排排版）。字幕不参与素材缓存，超长镜头在提交付费请求前拒绝。开启原生声音时每段带 audio 并在提示词末尾要求与画面匹配的环境声、动作声（不要旁白与背景音乐），关闭时不写任何声音描述。字幕是否烧录只影响合成，不进入提示词与素材哈希，切换字幕开关时素材全部复用；画面中不要出现文字由脚本的负面提示词约束。
 */
import {
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoAspectRatio,
  type VideoShot,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import type { VideoGenImageRef, VideoGenInput } from '@integrations/video-gen/video-gen.port'

export type ClipImageRef = VideoGenImageRef

const MAX_SEGMENT_SEC = 45
const MIN_SEGMENT_SEC = 2
const MAX_DESCRIPTION = 12000
export const CLIP_AUDIO_PROMPT =
  '声音：生成与画面匹配的真实环境声和动作音效，不要旁白或人声解说，不要背景音乐。'

/** 由存储 key 与内容哈希组成快照中的图片；扩展名或哈希不合规时返回 null */
export function imageRefOf(storageKey: string, digest: string | null): ClipImageRef | null {
  const extension = storageKey.slice(storageKey.lastIndexOf('.') + 1)
  if (!digest || !/^[a-f0-9]{64}$/.test(digest)) return null
  if (extension !== 'png' && extension !== 'jpg' && extension !== 'webp') return null
  return { key: storageKey, sha256: digest, extension }
}

export interface ClipPlanAssets {
  /** 已确认的三视图设定图 */
  sheet: ClipImageRef
  /** 人工上传的参考图，按上传时间正序 */
  references: ClipImageRef[]
  firstFrame?: ClipImageRef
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
}

export interface PlannedClip {
  /** 镜头序号；整段一次生成为 WHOLE_VIDEO_SHOT_INDEX */
  shotIndex: number
  input: VideoGenInput
}

type ReferenceRole = 'first' | 'sheet' | 'extra'

interface Segment {
  shotIndex: number
  durationSec: number
  body: string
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

function perShotSegments(input: ClipPlanInput): Segment[] {
  return input.shots.map((shot, index) => {
    const duration = shot.endSec - shot.startSec
    if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_SEGMENT_SEC) {
      throw BusinessException.invalidState(
        'HappyWan 每个镜头必须大于 0 且不超过 45 秒，请先拆分镜头',
      )
    }
    return {
      shotIndex: index,
      durationSec: Math.max(MIN_SEGMENT_SEC, Math.ceil(duration)),
      body: [shot.visual.trim(), ...promptTail(input)].filter(Boolean).join('\n'),
    }
  })
}

function singleSegment(input: ClipPlanInput): Segment {
  const first = input.shots[0] as VideoShot
  const last = input.shots[input.shots.length - 1] as VideoShot
  const duration = last.endSec - first.startSec
  if (!Number.isFinite(duration) || duration <= 0) {
    throw BusinessException.invalidState('脚本时间轴无效，无法整段生成')
  }
  if (duration > MAX_SEGMENT_SEC) {
    throw BusinessException.invalidState('整段时长超过 45 秒，请改为逐镜头生成')
  }
  const timeline = input.shots.flatMap(shot => {
    const visual = shot.visual.trim() || shot.caption.trim()
    if (!visual) return []
    const start = formatSec(shot.startSec - first.startSec)
    const end = formatSec(shot.endSec - first.startSec)
    return [`${start}–${end} 秒：${visual}`]
  })
  return {
    shotIndex: WHOLE_VIDEO_SHOT_INDEX,
    durationSec: Math.max(MIN_SEGMENT_SEC, Math.ceil(duration)),
    body: [...timeline, ...promptTail(input)].filter(Boolean).join('\n'),
  }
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

export function planClipInputs(input: ClipPlanInput): PlannedClip[] {
  if (!input.shots.length) throw BusinessException.invalidState('没有可生成的镜头')
  const segments =
    input.splitMode === VideoClipSplitMode.SINGLE ? [singleSegment(input)] : perShotSegments(input)
  const { assets } = input
  if (assets && input.guideMode === VideoClipGuideMode.FIRST_FRAME && !assets.firstFrame) {
    throw BusinessException.invalidState('首帧模式需要先上传首帧图')
  }
  const base = { aspectRatio: input.aspectRatio, ...(input.audio ? { audio: true } : {}) }
  const shared = assets
    ? [
        { role: 'sheet' as const, ref: assets.sheet },
        ...assets.references.map(ref => ({ role: 'extra' as const, ref })),
      ]
    : []
  return segments.map((segment, index) => {
    let clipInput: VideoGenInput
    if (index === 0 && assets?.firstFrame && input.guideMode === VideoClipGuideMode.FIRST_FRAME) {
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
    if (!clipInput.description.trim() || clipInput.description.length > MAX_DESCRIPTION) {
      throw BusinessException.invalidState('镜头提示词必须为 1–12000 字符')
    }
    return { shotIndex: segment.shotIndex, input: clipInput }
  })
}
