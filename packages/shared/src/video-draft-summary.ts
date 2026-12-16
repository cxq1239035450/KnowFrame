/**
 * @file 草稿改动摘要
 * @description 纯函数：比较两个草稿版本，生成“镜头 3、6 字幕；标题”这类一行中文摘要，供历史版本列表展示。只描述改了哪里，不复述内容。
 */
import { VIDEO_DRAFT_SUMMARY_MAX } from './constants/video-draft.constants'
import type { VideoDraftSnapshot } from './schemas/video-draft.schema'
import type { VideoShot } from './schemas/video-studio.schema'

type Shot = VideoDraftSnapshot['shots'][number]

const SHOT_FIELDS: readonly { label: string; same: (a: Shot, b: Shot) => boolean }[] = [
  { label: '画面', same: (a, b) => a.visual === b.visual },
  { label: '字幕', same: (a, b) => a.caption === b.caption },
  { label: '时间', same: (a, b) => a.startSec === b.startSec && a.endSec === b.endSec },
  {
    label: '配图',
    same: (a, b) =>
      JSON.stringify((a.resources ?? []).map(r => [r.kind, r.name, r.imageId])) ===
      JSON.stringify((b.resources ?? []).map(r => [r.kind, r.name, r.imageId])),
  },
  {
    label: '分段与承接',
    same: (a, b) =>
      Boolean(a.startNewGroup) === Boolean(b.startNewGroup) &&
      (a.entryGuide ?? null) === (b.entryGuide ?? null) &&
      Boolean(a.omitProductSheet) === Boolean(b.omitProductSheet),
  },
]

const TEXT_FIELDS: readonly [keyof VideoDraftSnapshot, string][] = [
  ['title', '标题'],
  ['script', '脚本正文'],
  ['videoPrompt', '画面提示词'],
  ['negativePrompt', '负面提示词'],
]

const SETTING_FIELDS: readonly (keyof VideoDraftSnapshot)[] = [
  'clipAudio',
  'captionsEnabled',
  'clipResolution',
  'clipModel',
  'clipSplitMode',
  'clipGuideMode',
]

function shotChanges(previous: readonly VideoShot[], next: readonly VideoShot[]): string[] {
  if (previous.length !== next.length) return [`镜头数 ${previous.length} → ${next.length}`]
  return SHOT_FIELDS.flatMap(({ label, same }) => {
    const numbers = next.flatMap((shot, index) => {
      const before = previous[index]
      return before && !same(before, shot) ? [index + 1] : []
    })
    return numbers.length ? [`镜头 ${numbers.join('、')} ${label}`] : []
  })
}

export function summarizeVideoDraftChange(
  previous: VideoDraftSnapshot | null,
  next: VideoDraftSnapshot,
): string {
  if (!previous) return next.shots.length ? `初稿 ${next.shots.length} 个镜头` : '初稿'
  const parts = [
    ...shotChanges(previous.shots, next.shots),
    ...TEXT_FIELDS.flatMap(([key, label]) => (previous[key] === next[key] ? [] : [label])),
    ...(SETTING_FIELDS.some(key => previous[key] !== next[key]) ? ['镜头生成设置'] : []),
  ]
  const summary = parts.length ? parts.join('；') : '内容未变化'
  return summary.length > VIDEO_DRAFT_SUMMARY_MAX
    ? summary.slice(0, VIDEO_DRAFT_SUMMARY_MAX - 1) + '…'
    : summary
}
