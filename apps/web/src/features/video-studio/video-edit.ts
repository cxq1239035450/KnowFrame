/**
 * @file 剪辑时间轴
 * @description 按当前任务分镜组织可选版本，保留上次提交的选择，按时间轴比例展示独立字幕，支持拆分和填补空白。
 */
import {
  VideoClipSplitMode,
  VideoClipStatus,
  WHOLE_VIDEO_SHOT_INDEX,
  type VideoClip,
  type VideoEdit,
  type VideoGeneration,
  type VideoShot,
} from '@knowframe/shared'

export type Cue = VideoEdit['captions'][number]

export interface SourceSlot {
  shotIndex: number
  startSec: number
  endSec: number
  versions: VideoClip[]
}

export function sourceSlots(
  g: Pick<VideoGeneration, 'clipSplitMode' | 'shots' | 'durationSec'>,
  clips: VideoClip[],
): SourceSlot[] {
  const shots =
    g.clipSplitMode === VideoClipSplitMode.SINGLE
      ? [{ shotIndex: WHOLE_VIDEO_SHOT_INDEX, startSec: 0, endSec: g.durationSec }]
      : g.shots.map(({ startSec, endSec }, shotIndex) => ({ shotIndex, startSec, endSec }))
  return shots.map(shot => ({
    ...shot,
    versions: clips
      .filter(
        c => c.status === VideoClipStatus.SUCCEEDED && c.shotIndex === shot.shotIndex && c.mediaUrl,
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
  return (
    g.edit ?? {
      clipIds: slots.map(slot => slot.versions[0]?.id ?? ''),
      keepAudio: g.clipAudio,
      captionsEnabled: g.captionsEnabled,
      captions: scriptCaptions(g.shots),
    }
  )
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
