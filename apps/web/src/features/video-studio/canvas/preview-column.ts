/**
 * @file 成片预览列展示规则
 * @description 按画布选用的版本和时间定位镜头，区分成片、首帧与产品示意图，推导字幕、合成摘要和禁用原因。
 */
import {
  VideoAspectRatio,
  VideoCaptionPosition,
  VideoGenerationStatus,
  type VideoClip,
  type VideoFinish,
  type VideoGeneration,
} from '@knowframe/shared'
import { FINISH_MUSIC_MODE_OPTIONS, musicModeOf } from '../finish-music'
import { initialEdit, previewPosition, repairSelection, sourceSlots } from '../video-edit'
import { workflowSteps } from '../video-workflow'

export type PreviewSource =
  | { kind: 'render' | 'poster'; url: string; label: string }
  | { kind: 'empty'; url: null; label: string }
  | {
      kind: 'clip'
      url: string
      label: string
      startSec: number
      endSec: number
      nextSec?: number
      audio: boolean
    }

interface PreviewOptions {
  selectedClipIds?: string[]
  currentSec?: number
  firstFrame?: string | null
}

export const CAPTION_POSITION_LABELS: Record<VideoCaptionPosition, string> = {
  [VideoCaptionPosition.DEFAULT]: '默认安全区',
  [VideoCaptionPosition.BOTTOM]: '底部居中',
  [VideoCaptionPosition.LEFT]: '左下角',
  [VideoCaptionPosition.TOP]: '顶部居中',
}

const ASPECT_RATIO_CSS: Record<VideoAspectRatio, string> = {
  [VideoAspectRatio.PORTRAIT]: '9 / 16',
  [VideoAspectRatio.LANDSCAPE]: '16 / 9',
  [VideoAspectRatio.SQUARE]: '1 / 1',
}

export function aspectRatioCss(ratio: VideoAspectRatio): string {
  return ASPECT_RATIO_CSS[ratio]
}

export function previewSource(
  g: VideoGeneration,
  clips: VideoClip[],
  { selectedClipIds, currentSec, firstFrame }: PreviewOptions = {},
): PreviewSource {
  const slots = sourceSlots(g, clips)
  const edit = initialEdit(g, slots)
  const fallback = repairSelection(slots, edit.clipIds)
  const selected = slots.map((slot, i) =>
    slot.versions.find(v => v.id === (selectedClipIds?.[i] || fallback[i])),
  )
  const changed = selected.some((clip, i) => clip && clip.id !== edit.clipIds[i])
  // 补生成镜头后，任务记录仍会带上次的 renderId，直到下次合成成功。
  const rendered = g.status === VideoGenerationStatus.RENDERED
  if (g.videoUrl && !changed && (rendered || !selected.some(Boolean))) {
    return {
      kind: 'render',
      url: g.videoUrl,
      label: rendered ? '已合成' : '上次成片',
    }
  }
  const index =
    currentSec === undefined
      ? selected.findIndex(clip => clip !== undefined)
      : previewPosition(slots, currentSec)?.index
  const slot = slots[index ?? -1]
  const clip = selected[index ?? -1]
  if (index !== undefined && slot && clip?.mediaUrl) {
    return {
      kind: 'clip',
      url: clip.mediaUrl,
      label: `P${index + 1} 镜头预览`,
      startSec: slot.startSec,
      endSec: slot.endSec,
      audio: edit.keepAudio && clip.audio,
      nextSec: selected[index + 1] ? slots[index + 1]?.startSec : undefined,
    }
  }
  if (firstFrame && (index ?? 0) <= 0) return { kind: 'poster', url: firstFrame, label: '首帧图' }
  if (g.imageUrl) return { kind: 'poster', url: g.imageUrl, label: '产品示意' }
  return { kind: 'empty', url: null, label: '暂无画面' }
}

/** 剪辑稿有独立字幕轨时以它为准，否则用分镜字幕；未指定时间时显示第一条非空字幕 */
export function previewCaption(
  g: Pick<VideoGeneration, 'edit' | 'shots' | 'captionsEnabled'>,
  currentSec?: number,
): string | null {
  if (!(g.edit?.captionsEnabled ?? g.captionsEnabled)) return null
  const rows = g.edit?.captions ?? g.shots
  const row =
    currentSec === undefined
      ? rows.find(r => r.caption.trim())
      : rows.find(r => r.startSec <= currentSec && currentSec < r.endSec)
  return row?.caption.trim() || null
}

export function clipAudioLabel(g: Pick<VideoGeneration, 'clipAudio' | 'edit'>): string {
  if (!g.clipAudio)
    return g.edit?.finish?.music || g.edit?.finish?.narration ? '无原声' : '未生成原声，成片静音'
  return (g.edit?.keepAudio ?? true) ? '开启保留' : '已关闭'
}

export function captionSettingLabel(g: Pick<VideoGeneration, 'edit' | 'captionsEnabled'>): string {
  if (!(g.edit?.captionsEnabled ?? g.captionsEnabled)) return '不烧录字幕'
  return CAPTION_POSITION_LABELS[g.edit?.captionPosition ?? VideoCaptionPosition.DEFAULT]
}

export function musicSettingLabel(finish: VideoFinish | undefined): string {
  const mode = musicModeOf(finish ?? {})
  return FINISH_MUSIC_MODE_OPTIONS.find(o => o.value === mode)?.label ?? '不加配乐'
}

/** 和素材就绪步骤共用前置检查，避免提前合成。 */
export function composeBlockedReason(
  g: Pick<VideoGeneration, 'id' | 'status' | 'script' | 'videoPrompt' | 'edit' | 'renderId'>,
): string | null {
  const step = workflowSteps('clips', g).find(s => s.id === 'edit')
  return step?.state === 'blocked' ? (step.reason ?? '暂时无法合成') : null
}
