/**
 * @file 草稿修改提案的审阅视图
 * @description 纯函数：由生成任务取出已保存的草稿快照，按当前已保存的草稿预演提案，把每个修改项转换为审阅行（所属分组、说明、原值与新值、预演结果与是否可勾选），统计已选、冲突与过期项，并把应用结果组装为创作助手来源的草稿保存请求。不发请求；应用规则与冲突判断全部来自 shared 的 applyDraftPatch。
 */
import {
  applyDraftPatch,
  type ApplyDraftPatchResult,
  describeDraftPatchOp,
  DraftPatchOpKind,
  DraftPatchOpOutcome,
  type SaveVideoDraftRequest,
  type StoredDraftPatchOp,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoDraftProposal,
  type VideoDraftSnapshot,
  VideoDraftSource,
  type VideoGeneration,
} from '@knowframe/shared'
import {
  CLIP_GUIDE_MODE_META,
  CLIP_MODEL_LABELS,
  CLIP_RESOLUTION_LABELS,
  CLIP_SPLIT_MODE_META,
} from './video-clips'

type DraftGeneration = Pick<
  VideoGeneration,
  | 'title'
  | 'script'
  | 'shots'
  | 'videoPrompt'
  | 'negativePrompt'
  | 'clipAudio'
  | 'captionsEnabled'
  | 'clipResolution'
  | 'clipModel'
  | 'clipSplitMode'
  | 'clipGuideMode'
  | 'draftRevision'
  | 'durationSec'
  | 'attempt'
>

export interface ProposalChange {
  label: string
  /** 当前已保存的内容；新增时为 null */
  before: string | null
  /** 提案的内容；删除时为 null */
  after: string | null
}

export interface ProposalItemView {
  id: string
  /** 所属分组，例如“镜头 3”“脚本” */
  group: string
  title: string
  changes: ProposalChange[]
  /** 全部勾选时的预演结果（冲突项按用户是否选择覆盖） */
  outcome: DraftPatchOpOutcome
  reason?: string
  /** 字段与用户之后的修改冲突，可以选择用提案覆盖 */
  conflict: boolean
  /** 已应用或已选择覆盖，可以勾选 */
  selectable: boolean
  checked: boolean
}

export interface ProposalGroupView {
  group: string
  items: ProposalItemView[]
}

export interface ProposalPreview {
  groups: ProposalGroupView[]
  total: number
  selectedCount: number
  conflictCount: number
  staleCount: number
  invalidCount: number
  /** 按当前勾选应用的结果 */
  result: ApplyDraftPatchResult
}

export interface ProposalSelection {
  selected?: ReadonlySet<string>
  overrides?: ReadonlySet<string>
}

/** 与服务端历史版本快照一致：未设置的生成选项取默认值 */
export function draftSnapshotOf(g: DraftGeneration): VideoDraftSnapshot {
  return {
    title: g.title,
    script: g.script,
    shots: g.shots,
    videoPrompt: g.videoPrompt,
    negativePrompt: g.negativePrompt,
    clipAudio: g.clipAudio,
    captionsEnabled: g.captionsEnabled,
    clipResolution: g.clipResolution ?? null,
    clipModel: g.clipModel ?? null,
    clipSplitMode: g.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
    clipGuideMode: g.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
  }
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
  omitProductSheet: '本镜不展示主产品',
  startNewGroup: '从本镜开始新的生成片段',
} as const
const SETTING_LABELS = {
  clipAudio: '原生声音',
  captionsEnabled: '烧录字幕',
  clipSplitMode: '生成方式',
  clipGuideMode: '引导方式',
  clipResolution: '画质',
  clipModel: '模型',
} as const

function formatSetting(field: keyof typeof SETTING_LABELS, value: unknown): string {
  if (value === null || value === undefined) return '默认'
  if (typeof value === 'boolean') return value ? '开启' : '关闭'
  switch (field) {
    case 'clipSplitMode':
      return CLIP_SPLIT_MODE_META[value as VideoClipSplitMode]?.label ?? String(value)
    case 'clipGuideMode':
      return CLIP_GUIDE_MODE_META[value as VideoClipGuideMode]?.label ?? String(value)
    case 'clipResolution':
      return CLIP_RESOLUTION_LABELS[value as keyof typeof CLIP_RESOLUTION_LABELS] ?? String(value)
    case 'clipModel':
      return CLIP_MODEL_LABELS[value as keyof typeof CLIP_MODEL_LABELS] ?? String(value)
    default:
      return String(value)
  }
}

const yesNo = (value: boolean | undefined): string => (value ? '是' : '否')
const seconds = (value: number): string => `${Math.round(value * 10) / 10}s`

function presentKeys<T extends object>(
  op: T,
  labels: Record<string, string>,
): Array<keyof T & string> {
  return (Object.keys(labels) as Array<keyof T & string>).filter(key => op[key] !== undefined)
}

function groupOf(op: StoredDraftPatchOp): string {
  switch (op.op) {
    case DraftPatchOpKind.SCRIPT_UPDATE:
      return '脚本'
    case DraftPatchOpKind.CLIP_SETTINGS_UPDATE:
      return '镜头生成设置'
    case DraftPatchOpKind.SHOTS_RETIME:
      return '时间轴'
    case DraftPatchOpKind.SHOT_INSERT:
      return op.after === 0 ? '新镜头（最前面）' : `新镜头（第 ${op.after} 镜之后）`
    default:
      return `镜头 ${op.shot}`
  }
}

function changesOf(op: StoredDraftPatchOp, draft: VideoDraftSnapshot): ProposalChange[] {
  switch (op.op) {
    case DraftPatchOpKind.SCRIPT_UPDATE:
      return presentKeys(op, SCRIPT_LABELS).map(field => ({
        label: SCRIPT_LABELS[field as keyof typeof SCRIPT_LABELS],
        before: draft[field as keyof typeof SCRIPT_LABELS] ?? '',
        after: String(op[field]),
      }))
    case DraftPatchOpKind.SHOT_UPDATE: {
      const shot = draft.shots[op.shot - 1]
      return presentKeys(op, SHOT_LABELS).map(field => {
        const label = SHOT_LABELS[field as keyof typeof SHOT_LABELS]
        if (field === 'visual' || field === 'caption')
          return { label, before: shot?.[field] ?? null, after: op[field] ?? '' }
        const key = field as 'omitProductSheet' | 'startNewGroup'
        return { label, before: yesNo(shot?.[key]), after: yesNo(op[key]) }
      })
    }
    case DraftPatchOpKind.CLIP_SETTINGS_UPDATE:
      return presentKeys(op, SETTING_LABELS).map(field => {
        const key = field as keyof typeof SETTING_LABELS
        return {
          label: SETTING_LABELS[key],
          before: formatSetting(key, draft[key]),
          after: formatSetting(key, op[key]),
        }
      })
    case DraftPatchOpKind.SHOTS_RETIME:
      return [
        {
          label: '各镜时长',
          before: draft.shots.map(shot => seconds(shot.endSec - shot.startSec)).join(' / '),
          after: op.durations.map(seconds).join(' / '),
        },
      ]
    case DraftPatchOpKind.SHOT_INSERT:
      return [
        { label: '画面', before: null, after: op.visual },
        { label: '字幕', before: null, after: op.caption },
        { label: '时长', before: null, after: seconds(op.durationSec) },
      ]
    case DraftPatchOpKind.SHOT_REMOVE:
      return [{ label: '删除镜头', before: draft.shots[op.shot - 1]?.visual ?? null, after: null }]
    case DraftPatchOpKind.SHOT_MOVE:
      return [{ label: '位置', before: `第 ${op.shot} 镜`, after: `第 ${op.to} 镜` }]
    case DraftPatchOpKind.SHOT_BIND_IMAGE:
      return [{ label: '配图', before: null, after: `${op.image} ${op.resource.name}` }]
    case DraftPatchOpKind.SHOT_UNBIND_IMAGE: {
      const resource = draft.shots[op.shot - 1]?.resources?.find(
        item => item.imageId === op.imageId,
      )
      return [{ label: '配图', before: `${op.image} ${resource?.name ?? ''}`.trim(), after: null }]
    }
  }
}

/** 默认勾选：全部勾选时能直接应用的项（冲突、过期与不能应用的项不勾选） */
export function defaultSelection(
  g: DraftGeneration,
  proposal: Pick<VideoDraftProposal, 'baseRevision' | 'ops'>,
): Set<string> {
  const full = applyDraftPatch(draftSnapshotOf(g), proposal, {
    currentRevision: g.draftRevision ?? 0,
    durationSec: g.durationSec,
  })
  return new Set(
    full.results
      .filter(result => result.outcome === DraftPatchOpOutcome.APPLIED)
      .map(result => result.id),
  )
}

export function previewProposal(
  g: DraftGeneration,
  proposal: Pick<VideoDraftProposal, 'baseRevision' | 'ops'>,
  selection: ProposalSelection = {},
): ProposalPreview {
  const draft = draftSnapshotOf(g)
  const base = { currentRevision: g.draftRevision ?? 0, durationSec: g.durationSec }
  const full = applyDraftPatch(draft, proposal, { ...base, overrides: selection.overrides })
  const selected = selection.selected ?? defaultSelection(g, proposal)
  const result = applyDraftPatch(draft, proposal, {
    ...base,
    selected,
    overrides: selection.overrides,
  })
  const groups: ProposalGroupView[] = []
  let selectedCount = 0
  proposal.ops.forEach((op, index) => {
    const outcome = full.results[index]
    if (!outcome) return
    const overridden = selection.overrides?.has(op.id) ?? false
    const conflict = outcome.outcome === DraftPatchOpOutcome.CONFLICT || overridden
    const selectable = outcome.outcome === DraftPatchOpOutcome.APPLIED
    const checked = selectable && selected.has(op.id)
    if (checked) selectedCount += 1
    const item: ProposalItemView = {
      id: op.id,
      group: groupOf(op),
      title: describeDraftPatchOp(op),
      changes: changesOf(op, draft),
      outcome: outcome.outcome,
      reason: outcome.reason,
      conflict,
      selectable,
      checked,
    }
    const existing = groups.find(entry => entry.group === item.group)
    if (existing) existing.items.push(item)
    else groups.push({ group: item.group, items: [item] })
  })
  const count = (outcome: DraftPatchOpOutcome) =>
    full.results.filter(item => item.outcome === outcome).length
  return {
    groups,
    total: proposal.ops.length,
    selectedCount,
    conflictCount: count(DraftPatchOpOutcome.CONFLICT),
    staleCount: count(DraftPatchOpOutcome.STALE),
    invalidCount: count(DraftPatchOpOutcome.INVALID),
    result,
  }
}

/** 应用结果保存为创作助手来源的新版本；画质与模型为 null 时沿用任务设置 */
export function buildCopilotSaveBody(
  g: Pick<VideoGeneration, 'attempt' | 'draftRevision'>,
  draft: VideoDraftSnapshot,
): SaveVideoDraftRequest | undefined {
  if (g.draftRevision === undefined || !draft.title || !draft.script || !draft.videoPrompt)
    return undefined
  return {
    attempt: g.attempt,
    draftRevision: g.draftRevision,
    source: VideoDraftSource.COPILOT,
    title: draft.title,
    script: draft.script,
    shots: draft.shots,
    videoPrompt: draft.videoPrompt,
    negativePrompt: draft.negativePrompt ?? '',
    clipAudio: draft.clipAudio,
    captionsEnabled: draft.captionsEnabled,
    clipSplitMode: draft.clipSplitMode,
    clipGuideMode: draft.clipGuideMode,
    ...(draft.clipResolution && { clipResolution: draft.clipResolution }),
    ...(draft.clipModel && { clipModel: draft.clipModel }),
  }
}
