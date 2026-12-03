/**
 * @file 分镜
 * @description 把口播脚本按句拆分为镜头，并按语速估算每个镜头的时长。
 */
import type { StoryboardScene } from '@knowframe/shared'

/** 中文口播约每秒 5 个字 */
export const CHARS_PER_SECOND = 5
export const MIN_SCENE_SEC = 2
export const MAX_SCENE_SEC = 10

export function buildStoryboard(script: string): StoryboardScene[] {
  return script
    .split(/[。！？!?\n]+/)
    .map(sentence => sentence.trim())
    .filter(Boolean)
    .map((sentence, index) => {
      const chars = Array.from(sentence)
      const seconds = Math.min(MAX_SCENE_SEC, Math.max(MIN_SCENE_SEC, chars.length / CHARS_PER_SECOND))
      return {
        index,
        description: `镜头 ${index + 1}：${chars.slice(0, 20).join('')}`,
        narration: sentence,
        durationSec: Math.round(seconds * 10) / 10,
      }
    })
}
