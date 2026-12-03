/**
 * @file 合成
 * @description 生成合成清单（镜头、配音、字幕的顺序与时长）。当前以清单代表成片；接入 FFmpeg 后在 media/ 中按清单输出真实视频。
 */
import type { StoryboardScene } from '@knowframe/shared'

export interface ComposeManifestInput {
  storyboard: StoryboardScene[]
  shotKeys: string[]
  voiceoverKey: string
  subtitlesKey: string
}

export function buildComposeManifest(input: ComposeManifestInput): string {
  const manifest = {
    version: 1,
    totalDurationSec: input.storyboard.reduce((sum, scene) => sum + scene.durationSec, 0),
    tracks: {
      video: input.storyboard.map((scene, i) => ({ key: input.shotKeys[i], durationSec: scene.durationSec })),
      audio: input.voiceoverKey,
      subtitles: input.subtitlesKey,
    },
  }
  return JSON.stringify(manifest, null, 2)
}
