/**
 * @file 镜头规划与生成请求
 * @description 维护分镜连续性和手动分组边界，构造镜头和脚本请求。同步匹配正文中的图片资源，保留脚本字幕初稿供剪辑页使用。
 */
import {
  videoResourceCatalog,
  syncShotResources,
  type RegenerateVideoScriptRequest,
  type RenderVideoRequest,
  VIDEO_MAX_SHOTS,
  type VideoShot,
  type VideoShotResource,
} from '@knowframe/shared'
import type { BuildResult } from './build-result'

/** 编辑中的分段：开始时间由上一段的结束时间推导，不单独保存 */
export interface ShotDraft {
  endSec: number
  caption: string
  visual: string
  resources?: VideoShotResource[]
  entryGuide?: VideoShot['entryGuide']
  startNewGroup?: boolean
  omitProductSheet?: boolean
}

export interface ScriptDraft {
  title: string
  script: string
  videoPrompt: string
  negativePrompt: string
}

const roundTenth = (value: number): number => Math.round(value * 10) / 10

export function formatSec(value: number): string {
  return `${roundTenth(value)}s`
}

export function toShotDrafts(shots: readonly VideoShot[], durationSec: number): ShotDraft[] {
  if (shots.length === 0) return [{ endSec: durationSec, caption: '', visual: '' }]
  return shots.map(
    (
      { endSec, caption, visual, resources, startNewGroup, entryGuide, omitProductSheet },
      index,
    ) => ({
      endSec,
      caption,
      visual,
      ...(resources?.length && { resources }),
      ...(entryGuide && { entryGuide }),
      ...(omitProductSheet && { omitProductSheet: true }),
      ...(index > 0 && startNewGroup && { startNewGroup: true }),
    }),
  )
}

export function chainShots(drafts: readonly ShotDraft[], durationSec: number): VideoShot[] {
  let startSec = 0
  return drafts.map((draft, index) => {
    const endSec = index === drafts.length - 1 ? durationSec : roundTenth(draft.endSec)
    const shot = {
      startSec,
      endSec,
      caption: draft.caption,
      visual: draft.visual,
      ...(draft.resources?.length && { resources: draft.resources }),
      ...(draft.entryGuide && { entryGuide: draft.entryGuide }),
      ...(draft.omitProductSheet && { omitProductSheet: true }),
      ...(index > 0 && draft.startNewGroup && { startNewGroup: true }),
    }
    startSec = endSec
    return shot
  })
}

/** 当末镜只剩 0.1 秒时选择最长可拆分镜头，避免形成零时长分镜。 */
export function addShot(
  drafts: readonly ShotDraft[],
  durationSec: number,
  index?: number,
): ShotDraft[] {
  if (drafts.length >= VIDEO_MAX_SHOTS) return [...drafts]
  const shots = chainShots(drafts, durationSec)
  const width = (shot: VideoShot): number => Math.round((shot.endSec - shot.startSec) * 10)
  const last = shots.length - 1
  const target =
    index ??
    (shots[last] && width(shots[last]) >= 2
      ? last
      : shots.reduce(
          (best, shot, i) => (width(shot) > (shots[best] ? width(shots[best]) : 0) ? i : best),
          -1,
        ))
  const shot = shots[target]
  const original = drafts[target]
  if (!shot || !original || width(shot) < 2) return [...drafts]
  const split = roundTenth((shot.startSec + shot.endSec) / 2)
  return [
    ...drafts.slice(0, target),
    { ...original, endSec: split },
    { endSec: shot.endSec, caption: '', visual: '' },
    ...drafts.slice(target + 1),
  ]
}

export function removeShot(drafts: readonly ShotDraft[], index: number): ShotDraft[] {
  if (drafts.length <= 1) return [...drafts]
  const remaining = drafts.filter((_, i) => i !== index)
  const end = drafts.at(-1)?.endSec
  if (index === 0 && remaining[0]) {
    const head = { ...remaining[0] }
    delete head.entryGuide
    remaining[0] = head
  }
  const next =
    index === drafts.length - 1 && end !== undefined
      ? updateShot(remaining, remaining.length - 1, { endSec: end })
      : remaining
  return syncShotResources(
    next[0]?.startNewGroup ? setGroupStart(next, 0, false) : next,
    videoResourceCatalog(drafts),
  )
}

/** 首镜始终是第一段的开始，取消手动边界后交还给智能分组。 */
export function setGroupStart(
  drafts: readonly ShotDraft[],
  index: number,
  enabled: boolean,
): ShotDraft[] {
  return drafts.map((draft, i) => {
    if (i !== index) return draft
    const { startNewGroup: _, ...rest } = draft
    return enabled && i > 0 ? { ...rest, startNewGroup: true } : rest
  })
}

export function updateShot(
  drafts: readonly ShotDraft[],
  index: number,
  patch: Partial<ShotDraft>,
): ShotDraft[] {
  const updated = drafts.map((draft, i) => (i === index ? { ...draft, ...patch } : draft))
  return patch.visual === undefined ? updated : syncShotResources(updated)
}

export function validateShots(shots: readonly VideoShot[], durationSec: number): string | null {
  for (const [index, shot] of shots.entries()) {
    if (!Number.isFinite(shot.endSec) || shot.endSec <= shot.startSec) {
      return `第 ${index + 1} 段的结束时间必须大于开始时间（${formatSec(shot.startSec)}）`
    }
    if (shot.endSec > durationSec) return `第 ${index + 1} 段超出了视频时长 ${durationSec} 秒`
  }
  return null
}

export function buildRenderRequest(
  draft: ScriptDraft,
  drafts: readonly ShotDraft[],
  durationSec: number,
): BuildResult<RenderVideoRequest> {
  const title = draft.title.trim()
  const videoPrompt = draft.videoPrompt.trim()
  if (!title || !videoPrompt) return { ok: false, error: '标题和文生视频提示词不能为空。' }
  const shots = chainShots(drafts, durationSec).map(shot => ({
    ...shot,
    caption: shot.caption.trim(),
    visual: shot.visual.trim(),
  }))
  const shotError = validateShots(shots, durationSec)
  if (shotError) return { ok: false, error: shotError }
  const script = draft.script.trim()
  return {
    ok: true,
    value: {
      title,
      videoPrompt,
      negativePrompt: draft.negativePrompt.trim(),
      shots,
      ...(script ? { script } : {}),
    },
  }
}

/** 没有脚本可改时（首次生成失败后重试），修改意见没有意义，不发送 */
export function buildRegenerateRequest(
  revisionNote: string | undefined,
  editable: boolean,
): RegenerateVideoScriptRequest {
  const note = revisionNote?.trim()
  return editable && note ? { revisionNote: note } : {}
}
