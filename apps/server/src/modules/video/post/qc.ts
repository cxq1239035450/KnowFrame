/**
 * @file 质量检查
 * @description 对分镜、字幕与配音做规则质检，输出 0~100 分与带时间码的问题列表。
 */
import { type QcIssue, QcIssueType, type QcReport, type StoryboardScene } from '@knowframe/shared'

/** 画面总时长与配音时长允许的相对误差 */
export const TIMING_TOLERANCE = 0.1
export const PENALTY_PER_ISSUE = 20

export interface QcInput {
  storyboard: StoryboardScene[]
  subtitles: string
  voiceoverDurationSec: number
}

export function evaluateQc(input: QcInput): QcReport {
  const issues: QcIssue[] = []
  if (input.storyboard.length === 0) {
    issues.push({ type: QcIssueType.CONTENT, timecode: '00:00:00', description: '脚本没有生成任何镜头' })
  }

  let cursor = 0
  for (const scene of input.storyboard) {
    if (!scene.narration.trim()) {
      issues.push({
        type: QcIssueType.CONTENT,
        timecode: formatTimecode(cursor),
        description: `镜头 ${scene.index + 1} 缺少旁白`,
      })
    }
    cursor += scene.durationSec
  }

  if (cursor > 0 && Math.abs(cursor - input.voiceoverDurationSec) / cursor > TIMING_TOLERANCE) {
    issues.push({
      type: QcIssueType.TIMING,
      timecode: '00:00:00',
      description: `画面总时长 ${cursor.toFixed(1)}s 与配音时长 ${input.voiceoverDurationSec.toFixed(1)}s 相差超过 ${TIMING_TOLERANCE * 100}%`,
    })
  }

  if (!input.subtitles.trim()) {
    issues.push({ type: QcIssueType.SUBTITLE, timecode: '00:00:00', description: '字幕为空' })
  }

  return {
    score: Math.max(0, 100 - issues.length * PENALTY_PER_ISSUE),
    passed: issues.length === 0,
    issues,
  }
}

export function formatTimecode(seconds: number): string {
  const total = Math.floor(seconds)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
}
