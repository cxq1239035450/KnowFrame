/**
 * @file 剪辑时间轴
 * @description 按实际生成的镜头范围组织素材版本，预览按段内偏移定位。字幕保留原分镜时间轴，支持拆分和填补空白。
 */
import {
  videoClipSegments,
  videoSegmentLabel,
  VideoClipStatus,
  type VideoClip,
  type VideoClipSegment,
  type VideoEdit,
  type VideoGeneration,
  type VideoShot,
} from '@knowframe/shared'

export type Cue = VideoEdit['captions'][number]

export interface SourceSlot extends VideoClipSegment {
  versions: VideoClip[]
}

export function sourceSlots(
  g: Pick<VideoGeneration, 'id' | 'clipSplitMode' | 'shots' | 'durationSec'>,
  clips: VideoClip[],
): SourceSlot[] {
  return videoClipSegments(g.shots, g.clipSplitMode).map(segment => ({
    ...segment,
    versions: clips
      .filter(
        c =>
          c.generationId === g.id &&
          c.status === VideoClipStatus.SUCCEEDED &&
          c.shotIndex === segment.shotIndex &&
          c.shotEndIndex === segment.shotEndIndex &&
          c.mediaUrl,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  }))
}

export function scriptCaptions(shots: VideoShot[]): Cue[] {
  return shots.map(({ startSec, endSec, caption }) => ({ startSec, endSec, caption }))
}

export function initialEdit(
  g: Pick<VideoGeneration, 'edit' | 'clipAudio' | 'captionsEnabled' | 'shots'>,
  slots: SourceSlot[],
): VideoEdit {
  if (g.edit) return { ...g.edit, clipIds: slots.map((_, i) => g.edit?.clipIds[i] ?? '') }
  return {
    clipIds: slots.map(slot => slot.versions[0]?.id ?? ''),
    keepAudio: g.clipAudio,
    captionsEnabled: g.captionsEnabled,
    captions: scriptCaptions(g.shots),
  }
}

/** 允许用户暂时输入越界时间，但预览条必须保持在片长范围内。 */
export function cueSpan(
  row: Cue,
  duration: number,
): { start: number; left: string; width: string } | null {
  const start = Math.max(0, row.startSec)
  const end = Math.min(duration, row.endSec)
  if (duration <= 0 || end <= start) return null
  return {
    start,
    left: `${(start / duration) * 100}%`,
    width: `${((end - start) / duration) * 100}%`,
  }
}

export function splitCue(cues: Cue[], index: number): Cue[] | null {
  const row = cues[index]
  if (!row) return null
  const mid = Math.round((row.startSec + row.endSec) * 5) / 10
  if (mid <= row.startSec || mid >= row.endSec) return null
  return [
    ...cues.slice(0, index),
    { ...row, endSec: mid },
    { startSec: mid, endSec: row.endSec, caption: '' },
    ...cues.slice(index + 1),
  ]
}

export function insertCue(cues: Cue[], duration: number): Cue[] | null {
  for (let i = 0; i <= cues.length; i++) {
    const startSec = cues[i - 1]?.endSec ?? 0
    const endSec = cues[i]?.startSec ?? duration
    if (endSec > startSec)
      return [...cues.slice(0, i), { startSec, endSec, caption: '' }, ...cues.slice(i)]
  }
  return null
}

export function cueError(cues: Cue[], index: number, duration: number): string | null {
  const row = cues[index]
  if (!row) return null
  if (row.startSec < 0 || row.endSec > duration) return `请将时间设在 0 到 ${duration} 秒之间`
  if (row.endSec <= row.startSec) return '结束时间必须晚于开始时间'
  if (row.startSec < (cues[index - 1]?.endSec ?? 0)) return `与第 ${index} 条字幕重叠`
  return null
}

export function previewPosition(
  slots: SourceSlot[],
  seconds: number,
): { index: number; offset: number } | undefined {
  const index = slots.findIndex(s => s.startSec <= seconds && seconds < s.endSec)
  const slot = slots[index]
  return slot ? { index, offset: seconds - slot.startSec } : undefined
}

/** 保留用户已有选择，只在明确点击补选按钮后才填补缺失版本。 */
export function repairSelection(slots: SourceSlot[], ids: string[]): string[] {
  return slots.map(
    (slot, i) =>
      slot.versions.find(v => v.id === ids[i])?.id ?? slot.versions[0]?.id ?? ids[i] ?? '',
  )
}

export function composeWarning(
  edit: VideoEdit,
  slots: SourceSlot[],
  duration: number,
): string | null {
  if (!slots.length) return '当前任务没有可用的时间轴。'
  const missing = slots.filter(slot => !slot.versions.length).map(videoSegmentLabel)
  if (missing.length) return `${missing.join('、')} 缺少素材，请返回生成镜头补齐。`
  if (slots.some((slot, i) => !slot.versions.some(v => v.id === edit.clipIds[i])))
    return '所选镜头版本已不可用，请更换版本。'
  for (let i = 0; i < edit.captions.length; i++) {
    const issue = cueError(edit.captions, i, duration)
    if (issue) return `第 ${i + 1} 条字幕${issue}。`
  }
  return null
}
