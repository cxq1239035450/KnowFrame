/**
 * @file 工作台即时编辑的草稿组装
 * @description 由生成任务的已保存内容与画布中的快捷修改（脚本字段、镜头画面/字幕、段首连续运镜引导、手工分段拆分或拖拽绑定素材）组装手动保存草稿的请求：镜头开始时间仍由上一镜推导，画面文字变化时重新匹配绑定的素材，需实拍镜头拒绝绑定 AI 生成图，首帧起拍时拒绝给第 1 段的分镜绑定参考图（服务端会丢弃），镜头生成设置沿用任务已保存的值；纯函数，不发请求。
 */
import {
  isLiveFootageShot,
  VideoClipGuideMode,
  VideoContinuation,
  type SaveVideoDraftRequest,
  type VideoGeneration,
  type VideoShot,
  type VideoShotResource,
} from '@knowframe/shared'
import type { BuildResult } from '../build-result'
import { draftSnapshotOf } from '../draft-patch-view'
import { FIRST_SEGMENT_REFERENCE_BLOCKED, isFirstSegmentShot } from '../first-frame-guard'
import { saveResourceBinding } from '../shot-resources'
import {
  buildRenderRequest,
  setGroupStart,
  type ScriptDraft,
  toShotDrafts,
  updateShot,
} from '../shots'
import { buildDraftSaveBody, supportsDraftHistory } from '../video-draft'

export interface ShotTextPatch {
  index: number
  visual?: string
  caption?: string
}

export interface ShotGuidePatch {
  index: number
  /** null 或 undefined 表示恢复为独立画面起拍 */
  entryGuide: VideoShot['entryGuide'] | null
}

export interface ShotGroupPatch {
  index: number
  startNewGroup: boolean
}

export interface ShotResourceBindPatch {
  shotIndex: number
  resource: VideoShotResource
  isAiGenerated?: boolean
}

export interface CanvasDraftPatch {
  script?: Partial<ScriptDraft>
  shots?: readonly ShotTextPatch[]
  shotGuides?: readonly ShotGuidePatch[]
  shotGroups?: readonly ShotGroupPatch[]
  bindResource?: ShotResourceBindPatch
}

export function scriptDraftOf(
  g: Pick<VideoGeneration, 'title' | 'script' | 'videoPrompt' | 'negativePrompt'>,
): ScriptDraft {
  return {
    title: g.title ?? '',
    script: g.script ?? '',
    videoPrompt: g.videoPrompt ?? '',
    negativePrompt: g.negativePrompt ?? '',
  }
}

export function canvasEditBlock(g: VideoGeneration): string | undefined {
  if (!supportsDraftHistory(g)) return '这个任务不支持保存草稿'
  if (g.running) return '任务执行中，完成后再修改'
  if (g.scriptReview.running) return '正在审核，审核完成后再修改'
  if (!g.shots.length) return '脚本还没有分镜，生成完成后再修改'
  return undefined
}

/** 首帧起拍时第 1 段只发送首帧图，给该段分镜绑定参考图不会生效 */
export function canvasBindBlock(
  g: Pick<VideoGeneration, 'shots' | 'clipSplitMode' | 'clipGuideMode'>,
  shotIndex: number,
): string | undefined {
  return g.clipGuideMode === VideoClipGuideMode.FIRST_FRAME &&
    isFirstSegmentShot(g.shots, g.clipSplitMode, shotIndex)
    ? FIRST_SEGMENT_REFERENCE_BLOCKED
    : undefined
}

export function buildCanvasDraftSave(
  g: VideoGeneration,
  patch: CanvasDraftPatch,
): BuildResult<SaveVideoDraftRequest> {
  const blocked = canvasEditBlock(g)
  if (blocked) return { ok: false, error: blocked }
  let drafts = toShotDrafts(g.shots, g.durationSec)
  for (const shot of patch.shots ?? []) {
    const target = drafts[shot.index]
    if (!target) return { ok: false, error: `第 ${shot.index + 1} 镜不存在` }
    drafts = updateShot(drafts, shot.index, {
      ...(shot.visual !== undefined && { visual: shot.visual }),
      ...(shot.caption !== undefined && { caption: shot.caption }),
    })
  }
  for (const guide of patch.shotGuides ?? []) {
    const target = drafts[guide.index]
    if (!target) return { ok: false, error: `第 ${guide.index + 1} 镜不存在` }
    const linked =
      guide.entryGuide === VideoContinuation.TAIL || guide.entryGuide === VideoContinuation.CONTEXT
    if (guide.index === 0 && linked) {
      return { ok: false, error: '第 1 镜没有上一段末帧可衔接' }
    }
    drafts = drafts.map((item, i) => {
      if (i !== guide.index) return item
      const { entryGuide: _, ...rest } = item
      return guide.entryGuide ? { ...rest, entryGuide: guide.entryGuide } : rest
    })
  }
  for (const group of patch.shotGroups ?? []) {
    if (!drafts[group.index]) return { ok: false, error: `第 ${group.index + 1} 镜不存在` }
    drafts = setGroupStart(drafts, group.index, group.startNewGroup)
  }
  if (patch.bindResource) {
    const { shotIndex, resource, isAiGenerated } = patch.bindResource
    const target = drafts[shotIndex]
    if (!target) return { ok: false, error: `第 ${shotIndex + 1} 镜不存在` }
    const bindBlocked = canvasBindBlock(g, shotIndex)
    if (bindBlocked) return { ok: false, error: bindBlocked }
    if (isAiGenerated && isLiveFootageShot(target)) {
      return { ok: false, error: '该镜头标注【需实拍素材】，不能绑定 AI 生成参考图' }
    }
    const bound = saveResourceBinding(drafts, shotIndex, resource)
    if (!bound) return { ok: false, error: '镜头画面描述超出长度上限，无法插入素材名称' }
    drafts = bound
  }
  const built = buildRenderRequest({ ...scriptDraftOf(g), ...patch.script }, drafts, g.durationSec)
  if (!built.ok) return built
  const snapshot = draftSnapshotOf(g)
  const body = buildDraftSaveBody(g, {
    ...built.value,
    clipAudio: snapshot.clipAudio,
    captionsEnabled: snapshot.captionsEnabled,
    clipSplitMode: snapshot.clipSplitMode,
    clipGuideMode: snapshot.clipGuideMode,
    ...(snapshot.clipResolution && { clipResolution: snapshot.clipResolution }),
    ...(snapshot.clipModel && { clipModel: snapshot.clipModel }),
  })
  return body ? { ok: true, value: body } : { ok: false, error: '这个任务不支持保存草稿' }
}
