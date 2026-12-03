/**
 * @file 字幕
 * @description 根据分镜时长生成 SRT 字幕。
 */
import type { StoryboardScene } from '@knowframe/shared'

export function buildSrt(storyboard: StoryboardScene[]): string {
  let cursor = 0
  return storyboard
    .map((scene, i) => {
      const start = cursor
      cursor += scene.durationSec
      return `${i + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(cursor)}\n${scene.narration}\n`
    })
    .join('\n')
}

export function formatSrtTime(seconds: number): string {
  const totalMs = Math.round(seconds * 1000)
  const ms = totalMs % 1000
  const totalSec = Math.floor(totalMs / 1000)
  const pad = (n: number, width = 2): string => String(n).padStart(width, '0')
  return `${pad(Math.floor(totalSec / 3600))}:${pad(Math.floor((totalSec % 3600) / 60))}:${pad(totalSec % 60)},${pad(ms, 3)}`
}
