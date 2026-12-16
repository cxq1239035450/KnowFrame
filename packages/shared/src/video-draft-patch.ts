/**
 * @file 草稿修改提案的预演与应用
 * @description 纯函数，前后端共用：按当前草稿逐项预演提案（applied / conflict / invalid / stale / skipped 及原因），得到应用后的草稿，并校验结果（镜头数、时间轴首尾相接且合计等于任务时长、长片每镜不超过 45 秒、同名资源一致）；结果不通过时整份提案不能应用。字段级修改在当前值不等于提案登记的原值时判为冲突，用户选择覆盖后才应用；插入、删除、移动镜头和调整时长只在草稿版本等于提案的基础版本时可用。另提供修改项的一行中文说明，供提案卡片、差异审阅与回传模型使用。
 */
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  VIDEO_MAX_SHOTS,
  VIDEO_SEGMENT_MAX_SEC,
} from './constants/video-studio.constants'
import { DraftPatchOpKind, DraftPatchOpOutcome } from './enums/video-draft.enum'
import type { VideoDraftSnapshot } from './schemas/video-draft.schema'
import type {
  DraftPatchOp,
  StoredDraftPatchOp,
  VideoDraftProposal,
} from './schemas/video-draft-patch.schema'
import type { VideoShotResource } from './schemas/video-reference.schema'
import type { VideoShot } from './schemas/video-studio.schema'

/** 时间轴合计与任务时长的允许误差（秒） */
const TIME_TOLERANCE_SEC = 0.05
/** 单个镜头的最短时长（秒），与服务端时间轴精确到 0.1 秒一致 */
const MIN_SHOT_SEC = 0.1

const round1 = (value: number): number => Math.round(value * 10) / 10

const STRUCTURAL_OPS: ReadonlySet<DraftPatchOpKind> = new Set([
  DraftPatchOpKind.SHOTS_RETIME,
  DraftPatchOpKind.SHOT_INSERT,
  DraftPatchOpKind.SHOT_REMOVE,
  DraftPatchOpKind.SHOT_MOVE,
])

/** 插入、删除、移动镜头与调整时长：改变镜头编号或时间轴，只能基于提案时的草稿版本应用 */
export function isStructuralDraftPatchOp(op: Pick<DraftPatchOp, 'op'>): boolean {
  return STRUCTURAL_OPS.has(op.op)
}

const SCRIPT_LABELS = {
  title: '标题',
  script: '脚本正文',
  videoPrompt: '画面提示词',
  negativePrompt: '负面提示词',
} as const
const SHOT_LABELS = {
  visual: '画面',
  caption: '字幕',
  omitProductSheet: '不展示主产品',
  startNewGroup: '新起片段',
} as const
const SETTING_LABELS = {
  clipAudio: '原生声音',
  captionsEnabled: '烧录字幕',
  clipSplitMode: '生成方式',
  clipGuideMode: '引导方式',
  clipResolution: '画质',
  clipModel: '模型',
} as const

type ScriptField = keyof typeof SCRIPT_LABELS
type ShotField = keyof typeof SHOT_LABELS
type SettingField = keyof typeof SETTING_LABELS

const SCRIPT_FIELDS = Object.keys(SCRIPT_LABELS) as ScriptField[]
const SHOT_FIELDS = Object.keys(SHOT_LABELS) as ShotField[]
const SETTING_FIELDS = Object.keys(SETTING_LABELS) as SettingField[]

function presentFields<K extends string>(
  op: Partial<Record<K, unknown>>,
  fields: readonly K[],
): K[] {
  return fields.filter(field => op[field] !== undefined)
}

/** 修改项的一行说明，如“镜头 3 画面、字幕”“在镜头 2 后插入镜头” */
export function describeDraftPatchOp(op: DraftPatchOp): string {
  switch (op.op) {
    case DraftPatchOpKind.SCRIPT_UPDATE:
      return `脚本：${presentFields(op, SCRIPT_FIELDS)
        .map(field => SCRIPT_LABELS[field])
        .join('、')}`
    case DraftPatchOpKind.SHOT_UPDATE:
      return `镜头 ${op.shot} ${presentFields(op, SHOT_FIELDS)
        .map(field => SHOT_LABELS[field])
        .join('、')}`
    case DraftPatchOpKind.SHOTS_RETIME:
      return `调整全部 ${op.durations.length} 个镜头的时长`
    case DraftPatchOpKind.SHOT_INSERT:
      return op.after === 0 ? '在最前面插入镜头' : `在镜头 ${op.after} 后插入镜头`
    case DraftPatchOpKind.SHOT_REMOVE:
      return `删除镜头 ${op.shot}`
    case DraftPatchOpKind.SHOT_MOVE:
      return `镜头 ${op.shot} 移到第 ${op.to} 位`
    case DraftPatchOpKind.SHOT_BIND_IMAGE:
      return `镜头 ${op.shot} 配图：绑定 ${op.image}`
    case DraftPatchOpKind.SHOT_UNBIND_IMAGE:
      return `镜头 ${op.shot} 配图：移除 ${op.image}`
    case DraftPatchOpKind.CLIP_SETTINGS_UPDATE:
      return `镜头生成设置：${presentFields(op, SETTING_FIELDS)
        .map(field => SETTING_LABELS[field])
        .join('、')}`
  }
}

export interface DraftPatchOpResult {
  id: string
  outcome: DraftPatchOpOutcome
  /** 不能应用或有冲突时的原因 */
  reason?: string
  /** applied 时是否真的改变了草稿；提案登记时不接受没有变化的修改项 */
  changed?: boolean
}

export interface ApplyDraftPatchOptions {
  /** 当前草稿版本，不等于提案的基础版本时结构性修改为 stale */
  currentRevision: number
  /** 任务时长，镜头时长合计必须等于它 */
  durationSec: number
  /** 用户勾选的修改项，不提供时为全部 */
  selected?: ReadonlySet<string>
  /** 用户选择用提案覆盖自己修改的冲突项 */
  overrides?: ReadonlySet<string>
}

export interface ApplyDraftPatchResult {
  /** 应用后的草稿；error 不为空时不能保存 */
  draft: VideoDraftSnapshot
  results: DraftPatchOpResult[]
  appliedOpIds: string[]
  /** 应用结果整体不合法的原因 */
  error: string | null
}

interface WorkingDraft {
  draft: VideoDraftSnapshot
  durations: number[]
  retimed: boolean
}

type StepResult = Omit<DraftPatchOpResult, 'id'>

const invalid = (reason: string): StepResult => ({ outcome: DraftPatchOpOutcome.INVALID, reason })
const conflict = (labels: readonly string[]): StepResult => ({
  outcome: DraftPatchOpOutcome.CONFLICT,
  reason: `${labels.join('、')}在提案之后被改过`,
})
const applied = (changed: boolean): StepResult => ({
  outcome: DraftPatchOpOutcome.APPLIED,
  changed,
})

const missingShot = (shot: number): StepResult => invalid(`没有第 ${shot} 镜`)

function sameValue(a: unknown, b: unknown): boolean {
  return (a ?? null) === (b ?? null)
}

const shotBool = (shot: VideoShot, field: 'omitProductSheet' | 'startNewGroup'): boolean =>
  Boolean(shot[field])

function shotValue(shot: VideoShot, field: ShotField): string | boolean {
  return field === 'visual' || field === 'caption' ? shot[field] : shotBool(shot, field)
}

function setShotFlag(
  shot: VideoShot,
  field: 'omitProductSheet' | 'startNewGroup',
  value: boolean,
): VideoShot {
  const next = { ...shot }
  if (value) next[field] = true
  else delete next[field]
  return next
}

function applyScriptUpdate(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'script.update' }>,
  override: boolean,
): StepResult {
  const fields = presentFields(op, SCRIPT_FIELDS)
  if (!fields.length) return invalid('没有要修改的字段')
  const conflicted = fields.filter(
    field => field in op.before && !sameValue(work.draft[field], op.before[field]),
  )
  if (conflicted.length && !override) return conflict(conflicted.map(f => SCRIPT_LABELS[f]))
  const next = { ...work.draft }
  for (const field of fields) next[field] = op[field] ?? null
  const changed = fields.some(field => !sameValue(work.draft[field], next[field]))
  work.draft = next
  return applied(changed)
}

function applyShotUpdate(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'shot.update' }>,
  override: boolean,
): StepResult {
  const index = op.shot - 1
  const shot = work.draft.shots[index]
  if (!shot) return missingShot(op.shot)
  const fields = presentFields(op, SHOT_FIELDS)
  if (!fields.length) return invalid('没有要修改的字段')
  const conflicted = fields.filter(
    field => op.before[field] !== undefined && !sameValue(shotValue(shot, field), op.before[field]),
  )
  if (conflicted.length && !override) return conflict(conflicted.map(f => SHOT_LABELS[f]))
  let next: VideoShot = { ...shot }
  if (op.visual !== undefined) next.visual = op.visual
  if (op.caption !== undefined) next.caption = op.caption
  if (op.omitProductSheet !== undefined)
    next = setShotFlag(next, 'omitProductSheet', op.omitProductSheet)
  if (op.startNewGroup !== undefined) next = setShotFlag(next, 'startNewGroup', op.startNewGroup)
  const changed = fields.some(field => shotValue(shot, field) !== shotValue(next, field))
  work.draft = { ...work.draft, shots: work.draft.shots.map((s, i) => (i === index ? next : s)) }
  return applied(changed)
}

function applyRetime(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'shots.retime' }>,
  durationSec: number,
): StepResult {
  if (op.durations.length !== work.draft.shots.length)
    return invalid(
      `给出了 ${op.durations.length} 个时长，但草稿有 ${work.draft.shots.length} 个镜头`,
    )
  const durations = op.durations.map(round1)
  if (durations.some(value => value < MIN_SHOT_SEC)) return invalid('每个镜头至少 0.1 秒')
  const total = round1(durations.reduce((sum, value) => sum + value, 0))
  if (Math.abs(total - durationSec) > TIME_TOLERANCE_SEC)
    return invalid(`镜头时长合计 ${total} 秒，任务时长是 ${durationSec} 秒`)
  const changed = durations.some((value, i) => value !== round1(work.durations[i] ?? 0))
  work.durations = durations
  work.retimed = true
  return applied(changed)
}

function applyInsert(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'shot.insert' }>,
): StepResult {
  const count = work.draft.shots.length
  if (op.after > count) return invalid(`没有第 ${op.after} 镜，不能插在它后面`)
  if (count >= VIDEO_MAX_SHOTS) return invalid('镜头数量已达上限')
  const donor = Math.max(op.after - 1, 0)
  const duration = round1(op.durationSec)
  const remaining = round1((work.durations[donor] ?? 0) - duration)
  if (duration < MIN_SHOT_SEC || remaining < MIN_SHOT_SEC)
    return invalid(
      `第 ${donor + 1} 镜只有 ${round1(work.durations[donor] ?? 0)} 秒，分不出 ${duration} 秒`,
    )
  const durations = work.durations.map((value, i) => (i === donor ? remaining : value))
  const shot: VideoShot = { startSec: 0, endSec: 0, visual: op.visual, caption: op.caption }
  durations.splice(op.after, 0, duration)
  const shots = [...work.draft.shots]
  shots.splice(op.after, 0, shot)
  work.draft = { ...work.draft, shots }
  work.durations = durations
  work.retimed = true
  return applied(true)
}

function applyRemove(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'shot.remove' }>,
): StepResult {
  const index = op.shot - 1
  if (!work.draft.shots[index]) return missingShot(op.shot)
  if (work.draft.shots.length === 1) return invalid('不能删除唯一的镜头')
  const receiver = index > 0 ? index - 1 : 1
  const durations = work.durations.map((value, i) =>
    i === receiver ? round1(value + (work.durations[index] ?? 0)) : value,
  )
  durations.splice(index, 1)
  work.draft = { ...work.draft, shots: work.draft.shots.filter((_, i) => i !== index) }
  work.durations = durations
  work.retimed = true
  return applied(true)
}

function applyMove(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'shot.move' }>,
): StepResult {
  const from = op.shot - 1
  const to = op.to - 1
  if (!work.draft.shots[from]) return missingShot(op.shot)
  if (!work.draft.shots[to]) return missingShot(op.to)
  if (from === to) return applied(false)
  const shots = [...work.draft.shots]
  const durations = [...work.durations]
  const [shot] = shots.splice(from, 1)
  const [duration] = durations.splice(from, 1)
  if (!shot || duration === undefined) return missingShot(op.shot)
  shots.splice(to, 0, shot)
  durations.splice(to, 0, duration)
  work.draft = { ...work.draft, shots }
  work.durations = durations
  work.retimed = true
  return applied(true)
}

function applyBindImage(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'shot.bindImage' }>,
): StepResult {
  const index = op.shot - 1
  const shot = work.draft.shots[index]
  if (!shot) return missingShot(op.shot)
  const resources = shot.resources ?? []
  if (resources.some(item => item.imageId === op.resource.imageId)) return applied(false)
  if (resources.some(item => item.name === op.resource.name))
    return invalid(`第 ${op.shot} 镜已有名为“${op.resource.name}”的其他配图`)
  if (resources.length >= VIDEO_MAX_REFERENCE_IMAGES) return invalid('这一镜的配图数量已达上限')
  const next: VideoShot = { ...shot, resources: [...resources, op.resource] }
  work.draft = { ...work.draft, shots: work.draft.shots.map((s, i) => (i === index ? next : s)) }
  return applied(true)
}

function applyUnbindImage(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'shot.unbindImage' }>,
): StepResult {
  const index = op.shot - 1
  const shot = work.draft.shots[index]
  if (!shot) return missingShot(op.shot)
  const kept = (shot.resources ?? []).filter(item => item.imageId !== op.imageId)
  if (kept.length === (shot.resources ?? []).length) return applied(false)
  const next: VideoShot = { ...shot }
  if (kept.length) next.resources = kept
  else delete next.resources
  work.draft = { ...work.draft, shots: work.draft.shots.map((s, i) => (i === index ? next : s)) }
  return applied(true)
}

function applySettings(
  work: WorkingDraft,
  op: Extract<StoredDraftPatchOp, { op: 'clipSettings.update' }>,
  override: boolean,
): StepResult {
  const fields = presentFields(op, SETTING_FIELDS)
  if (!fields.length) return invalid('没有要修改的字段')
  const conflicted = fields.filter(
    field => field in op.before && !sameValue(work.draft[field], op.before[field]),
  )
  if (conflicted.length && !override) return conflict(conflicted.map(f => SETTING_LABELS[f]))
  const next: VideoDraftSnapshot = { ...work.draft }
  if (op.clipAudio !== undefined) next.clipAudio = op.clipAudio
  if (op.captionsEnabled !== undefined) next.captionsEnabled = op.captionsEnabled
  if (op.clipSplitMode !== undefined) next.clipSplitMode = op.clipSplitMode
  if (op.clipGuideMode !== undefined) next.clipGuideMode = op.clipGuideMode
  if (op.clipResolution !== undefined) next.clipResolution = op.clipResolution
  if (op.clipModel !== undefined) next.clipModel = op.clipModel
  const changed = fields.some(field => !sameValue(work.draft[field], next[field]))
  work.draft = next
  return applied(changed)
}

function applyOp(
  work: WorkingDraft,
  op: StoredDraftPatchOp,
  override: boolean,
  durationSec: number,
): StepResult {
  switch (op.op) {
    case DraftPatchOpKind.SCRIPT_UPDATE:
      return applyScriptUpdate(work, op, override)
    case DraftPatchOpKind.SHOT_UPDATE:
      return applyShotUpdate(work, op, override)
    case DraftPatchOpKind.SHOTS_RETIME:
      return applyRetime(work, op, durationSec)
    case DraftPatchOpKind.SHOT_INSERT:
      return applyInsert(work, op)
    case DraftPatchOpKind.SHOT_REMOVE:
      return applyRemove(work, op)
    case DraftPatchOpKind.SHOT_MOVE:
      return applyMove(work, op)
    case DraftPatchOpKind.SHOT_BIND_IMAGE:
      return applyBindImage(work, op)
    case DraftPatchOpKind.SHOT_UNBIND_IMAGE:
      return applyUnbindImage(work, op)
    case DraftPatchOpKind.CLIP_SETTINGS_UPDATE:
      return applySettings(work, op, override)
  }
}

/** 按时长重新排出首尾相接的时间轴，边界精确到 0.1 秒，最后一镜止于任务时长 */
function retime(
  shots: readonly VideoShot[],
  durations: readonly number[],
  durationSec: number,
): VideoShot[] {
  let cursor = 0
  return shots.map((shot, index) => {
    const startSec = cursor
    const endSec =
      index === shots.length - 1 ? durationSec : round1(cursor + (durations[index] ?? 0))
    cursor = endSec
    return { ...shot, startSec, endSec }
  })
}

function resourceIssue(shots: readonly VideoShot[]): string | null {
  const byName = new Map<string, VideoShotResource>()
  for (const [index, shot] of shots.entries()) {
    for (const resource of shot.resources ?? []) {
      const existing = byName.get(resource.name)
      if (
        existing &&
        (existing.imageId !== resource.imageId ||
          existing.kind !== resource.kind ||
          existing.fileName !== resource.fileName)
      )
        return `第 ${index + 1} 镜的配图“${resource.name}”与其他镜头的同名配图不是同一张图`
      byName.set(resource.name, resource)
    }
  }
  return byName.size > VIDEO_MAX_REFERENCE_IMAGES ? '配图数量超出上限' : null
}

function validate(work: WorkingDraft, durationSec: number): string | null {
  const { shots } = work.draft
  if (!shots.length) return '至少需要一个镜头'
  if (shots.length > VIDEO_MAX_SHOTS) return '镜头数量超出上限'
  if (work.retimed) {
    const total = round1(work.durations.reduce((sum, value) => sum + value, 0))
    if (Math.abs(total - durationSec) > TIME_TOLERANCE_SEC)
      return `镜头时长合计 ${total} 秒，与任务时长 ${durationSec} 秒不符`
  }
  for (const [index, shot] of shots.entries()) {
    const length = round1(shot.endSec - shot.startSec)
    if (length < MIN_SHOT_SEC) return `第 ${index + 1} 镜的时长不足 0.1 秒`
    if (durationSec > VIDEO_SEGMENT_MAX_SEC && length > VIDEO_SEGMENT_MAX_SEC)
      return `第 ${index + 1} 镜 ${length} 秒，长片每镜不能超过 ${VIDEO_SEGMENT_MAX_SEC} 秒`
    const previous = shots[index - 1]
    if (previous && Math.abs(previous.endSec - shot.startSec) > TIME_TOLERANCE_SEC)
      return `第 ${index} 镜与第 ${index + 1} 镜的时间没有首尾相接`
  }
  return resourceIssue(shots)
}

/** 按当前草稿逐项预演并应用提案；不修改传入的草稿 */
export function applyDraftPatch(
  draft: VideoDraftSnapshot,
  proposal: Pick<VideoDraftProposal, 'baseRevision' | 'ops'>,
  options: ApplyDraftPatchOptions,
): ApplyDraftPatchResult {
  const work: WorkingDraft = {
    draft,
    durations: draft.shots.map(shot => round1(shot.endSec - shot.startSec)),
    retimed: false,
  }
  const stale = options.currentRevision !== proposal.baseRevision
  const results = proposal.ops.map((op): DraftPatchOpResult => {
    if (options.selected && !options.selected.has(op.id))
      return { id: op.id, outcome: DraftPatchOpOutcome.SKIPPED }
    if (stale && isStructuralDraftPatchOp(op))
      return {
        id: op.id,
        outcome: DraftPatchOpOutcome.STALE,
        reason: '草稿已更新，调整镜头结构需要助手基于最新草稿重新提案',
      }
    return {
      id: op.id,
      ...applyOp(work, op, options.overrides?.has(op.id) ?? false, options.durationSec),
    }
  })
  if (work.retimed)
    work.draft = {
      ...work.draft,
      shots: retime(work.draft.shots, work.durations, options.durationSec),
    }
  return {
    draft: work.draft,
    results,
    appliedOpIds: results
      .filter(result => result.outcome === DraftPatchOpOutcome.APPLIED)
      .map(result => result.id),
    error: validate(work, options.durationSec),
  }
}
