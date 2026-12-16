/**
 * @file 单标签页剪辑草稿
 * @description 草稿按企业、任务、轮次、原分镜时间轴和生成分组隔离。仅保存剪辑字段，允许未修正的时间冲突，提交时仍按共享契约校验。
 */
import {
  VIDEO_MAX_CAPTIONS,
  VIDEO_MAX_CAPTION,
  VIDEO_MAX_SHOTS,
  videoClipSegments,
  VideoClipSplitMode,
  VideoEditSchema,
  type VideoEdit,
  type VideoGeneration,
} from '@knowframe/shared'
import { z } from 'zod'

type DraftVersion = Pick<
  VideoGeneration,
  'id' | 'attempt' | 'clipSplitMode' | 'shots' | 'durationSec'
>

const DraftSchema = VideoEditSchema.extend({
  clipIds: z
    .array(z.union([z.uuid(), z.literal('')]))
    .min(1)
    .max(VIDEO_MAX_SHOTS),
  captions: z
    .array(
      z.object({
        startSec: z.number().nonnegative(),
        endSec: z.number().nonnegative(),
        caption: z.string().max(VIDEO_MAX_CAPTION),
      }),
    )
    .max(VIDEO_MAX_CAPTIONS),
})

export function editVersion(g: DraftVersion): string {
  // 审核中直接修改分镜时长时，attempt 可能不变。仅按轮次恢复会把旧字幕放到新时间轴。
  return JSON.stringify([
    g.id,
    g.attempt,
    g.clipSplitMode,
    g.durationSec,
    g.shots.map(s => [s.startSec, s.endSec]),
    // 场景、正文长度或手工断点均可能改变分组。只记录分段起点，保留旧模式的存储键。
    ...(g.clipSplitMode === VideoClipSplitMode.SMART
      ? [videoClipSegments(g.shots, g.clipSplitMode).map(s => s.shotIndex)]
      : []),
  ])
}

export function editDraftKey(workspaceId: string | undefined, g: DraftVersion): string | undefined {
  if (!workspaceId) return undefined
  return `knowframe.video-edit:${workspaceId}:${editVersion(g)}`
}

export function readEditDraft(key: string | undefined, slotCount: number): VideoEdit | undefined {
  if (!key) return
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return
    const parsed = DraftSchema.safeParse(JSON.parse(raw))
    if (parsed.success && parsed.data.clipIds.length === slotCount) return parsed.data
  } catch {
    // 用户可能禁用存储，或旧版草稿格式已失效。继续使用服务端记录。
  }
}

export function saveEditDraft(key: string | undefined, edit?: VideoEdit): boolean {
  if (!key) return false
  try {
    if (edit) sessionStorage.setItem(key, JSON.stringify(DraftSchema.parse(edit)))
    else sessionStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

function sameFinish(a: VideoEdit['finish'], b: VideoEdit['finish']): boolean {
  return (
    Boolean(a?.titleCard) === Boolean(b?.titleCard) &&
    Boolean(a?.music) === Boolean(b?.music) &&
    (a?.musicAssetId ?? '') === (b?.musicAssetId ?? '') &&
    Boolean(a?.narration) === Boolean(b?.narration)
  )
}

export function sameEdit(a: VideoEdit, b: VideoEdit): boolean {
  return (
    sameFinish(a.finish, b.finish) &&
    a.captionsEnabled === b.captionsEnabled &&
    a.keepAudio === b.keepAudio &&
    a.captionPosition === b.captionPosition &&
    a.clipIds.length === b.clipIds.length &&
    a.clipIds.every((id, i) => id === b.clipIds[i]) &&
    a.captions.length === b.captions.length &&
    a.captions.every((row, i) => {
      const other = b.captions[i]
      return (
        row.caption === other?.caption &&
        row.startSec === other.startSec &&
        row.endSec === other.endSec
      )
    })
  )
}
