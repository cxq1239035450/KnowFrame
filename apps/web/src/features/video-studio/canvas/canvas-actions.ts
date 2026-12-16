/**
 * @file 画布原地高频动作前置计算
 * @description 为画布送审、生成计划和简单合成提供纯函数校验，沿用已保存的合成设置，按当前采用的镜头版本提交。生成计划只读，未完成或已过期的生成前审核不阻塞查看计划。
 */
import {
  ComposeVideoRequestSchema,
  findVideoProductionGuardIssue,
  type ComposeVideoRequest,
  type ProductViewSet,
  type RenderVideoRequest,
  type VideoClip,
  type VideoGeneration,
  type VideoReferenceImageSet,
  type VideoStudioMeta,
} from '@knowframe/shared'
import type { BuildResult } from '../build-result'
import { matchesReviewedDraft } from '../production-review'
import { productionBlock } from '../production-stage'
import { canUseFirstFrameMode } from '../reference-images'
import { resourceIssue } from '../shot-resources'
import { buildRenderRequest, toShotDrafts } from '../shots'
import {
  buildClipRenderFields,
  guideModeIssue,
  initialClipModes,
  initialClipSpec,
} from '../video-clips'
import { composeWarning, initialEdit, repairSelection, sourceSlots } from '../video-edit'
import { scriptDraftOf } from './canvas-draft'

export interface CanvasProductionInput {
  generation: VideoGeneration
  clipEngine: VideoStudioMeta['clipEngine'] | undefined
  views: ProductViewSet | undefined
  viewsError: boolean
  refs: VideoReferenceImageSet | undefined
  refsError: boolean
  assetChanges: number
}

export interface CanvasProductionState {
  body?: RenderVideoRequest
  /** 素材未确认、脚本为空或参考图缺失等阻塞原因 */
  block?: string
  /** 当前已保存草稿是否与最近一次完成的生成前审核一致 */
  current: boolean
  /** 生产安全护栏问题（如仍有待补充事实标记） */
  guardIssue?: string
  /** 点击「查看生成计划」无法打开弹窗时的明确指引；未审核不算阻塞，由调用方询问是否跳过审核 */
  planBlockReason?: string
}

export function buildCanvasProductionState(input: CanvasProductionInput): CanvasProductionState {
  const { generation: g, clipEngine, views, viewsError, refs, refsError, assetChanges } = input
  const script = scriptDraftOf(g)
  const shots = toShotDrafts(g.shots, g.durationSec)
  const spec = initialClipSpec(g, clipEngine)
  const modes = initialClipModes(g)
  const hasFirstFrame = canUseFirstFrameMode(refs)
  const fields = buildClipRenderFields({
    regenerateClipIds: [],
    spec,
    modes,
    audio: g.clipAudio,
  })
  const built = buildRenderRequest(script, shots, g.durationSec)
  const body: RenderVideoRequest | undefined = built.ok
    ? {
        ...built.value,
        ...fields,
        attempt: g.attempt,
        ...(g.draftRevision !== undefined && { draftRevision: g.draftRevision }),
      }
    : undefined
  const invalid = !built.ok
    ? built.error
    : !script.script.trim()
      ? '请填写脚本正文后再提交审核'
      : refs
        ? (guideModeIssue(modes.guideMode, hasFirstFrame) ?? resourceIssue(shots, refs.references))
        : undefined
  const confirmed = Boolean(g.productViewsConfirmed && views?.confirmed && !views.running)
  const sheetSkipped = Boolean(views?.skipped)
  const rawBlock = productionBlock({
    assetsPending: !views || !refs || assetChanges > 0,
    assetsError: viewsError || refsError,
    sheetRunning: Boolean(views?.running),
    sheetAvailable: Boolean(views?.current?.imageUrl),
    sheetSkipped,
    confirmed,
    invalid,
  })
  const block = rawBlock?.reason
  const current = !block && Boolean(body && matchesReviewedDraft(g, body))
  const guardIssue = findVideoProductionGuardIssue({
    script: body?.script ?? g.script,
    publishCopy: g.publishCopy,
    shots: body?.shots ?? g.shots,
  })
  let planBlockReason: string | undefined
  if (g.running) planBlockReason = '任务正在执行中，请稍候'
  else if (g.scriptReview.running)
    planBlockReason = '正在进行生成前审核，审核完成后即可查看生成计划'
  else if (!clipEngine) planBlockReason = '当前环境未配置视频镜头生成引擎'
  else if (block) planBlockReason = block
  else if (guardIssue) planBlockReason = guardIssue

  return {
    ...(body && { body }),
    ...(block && { block }),
    current,
    ...(guardIssue && { guardIssue }),
    ...(planBlockReason && { planBlockReason }),
  }
}

export function buildQuickComposeBody(
  generation: VideoGeneration,
  clips: VideoClip[],
  selectedClipIds?: string[],
): BuildResult<ComposeVideoRequest> {
  if (generation.running) return { ok: false, error: '任务正在执行中，请稍候' }
  const slots = sourceSlots(generation, clips)
  if (!slots.some(slot => slot.versions.length > 0)) {
    return { ok: false, error: '还没有已生成的镜头素材，请先生成镜头' }
  }
  const base = initialEdit(generation, slots)
  // 只补齐未指定的段。明确选中的版本若已失效，交给校验提示，不能静默改用其他素材。
  const fallback = repairSelection(slots, base.clipIds)
  const edit = { ...base, clipIds: fallback.map((id, i) => selectedClipIds?.[i] || id) }
  const warning = composeWarning(edit, slots, generation.durationSec)
  if (warning) return { ok: false, error: warning }
  const selected = slots.map((slot, i) => slot.versions.find(v => v.id === edit.clipIds[i]))
  const keepAudio = selected.some(v => v?.audio) && edit.keepAudio
  const parsed = ComposeVideoRequestSchema.safeParse({
    ...edit,
    keepAudio,
    attempt: generation.attempt,
  })
  if (!parsed.success) return { ok: false, error: '合成参数不完整，请核对镜头版本与字幕。' }
  return { ok: true, value: parsed.data }
}
