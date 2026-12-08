/**
 * @file 分段字幕与渲染请求
 * @description 维护脚本面板中可编辑的分段：时间轴首尾相接、最后一段固定到视频结尾；把编辑后的脚本转换为渲染请求与重新生成脚本请求。纯函数，便于单测。
 */
import {
  type RegenerateVideoScriptRequest,
  type RenderVideoRequest,
  VIDEO_MAX_SHOTS,
  type VideoShot,
} from '@knowframe/shared'
import type { BuildResult } from './build-result'

/** 编辑中的分段：开始时间由上一段的结束时间推导，不单独保存 */
export interface ShotDraft {
  endSec: number
  caption: string
  visual: string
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
  return shots.map(({ endSec, caption, visual }) => ({ endSec, caption, visual }))
}

export function chainShots(drafts: readonly ShotDraft[], durationSec: number): VideoShot[] {
  let startSec = 0
  return drafts.map((draft, index) => {
    const endSec = index === drafts.length - 1 ? durationSec : roundTenth(draft.endSec)
    const shot = { startSec, endSec, caption: draft.caption, visual: draft.visual }
    startSec = endSec
    return shot
  })
}

/** 新分段从最后一段的中点切开，保证时间轴仍然覆盖整条视频 */
export function addShot(drafts: readonly ShotDraft[], durationSec: number): ShotDraft[] {
  if (drafts.length >= VIDEO_MAX_SHOTS) return [...drafts]
  const lastStart = drafts.length > 1 ? (drafts[drafts.length - 2]?.endSec ?? 0) : 0
  const split = roundTenth((lastStart + durationSec) / 2)
  const head = drafts.map((draft, index) =>
    index === drafts.length - 1 ? { ...draft, endSec: split } : draft,
  )
  return [...head, { endSec: durationSec, caption: '', visual: '' }]
}

export function removeShot(drafts: readonly ShotDraft[], index: number): ShotDraft[] {
  if (drafts.length <= 1) return [...drafts]
  return drafts.filter((_, i) => i !== index)
}

export function updateShot(
  drafts: readonly ShotDraft[],
  index: number,
  patch: Partial<ShotDraft>,
): ShotDraft[] {
  return drafts.map((draft, i) => (i === index ? { ...draft, ...patch } : draft))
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
