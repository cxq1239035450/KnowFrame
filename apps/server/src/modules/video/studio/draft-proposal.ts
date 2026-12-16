/**
 * @file 草稿修改提案登记
 * @description 纯函数：把创作助手给出的修改项登记为提案。为每项补全 id（o1、o2…）与被修改字段的原值，把配图别名解析为本任务参考图的分镜资源（沿用其他镜头里这张图的名称与类型，名称冲突时加上别名），再按当前草稿预演整份提案；有不能应用、与当前内容相同的项或应用结果不合法时返回逐项原因，由调用方回传给模型修正，不登记。
 */
import {
  applyDraftPatch,
  describeDraftPatchOp,
  type DraftPatchOp,
  DraftPatchOpKind,
  DraftPatchOpOutcome,
  parseVideoImageAlias,
  type StoredDraftPatchOp,
  type VideoDraftProposal,
  type VideoDraftSnapshot,
  VideoImageAliasKind,
  VideoReferenceRole,
  VideoResourceKind,
  type VideoShotResource,
  videoImageAlias,
  videoResourceCatalog,
} from '@knowframe/shared'
import type { AliasImageRow } from './draft-assistant'

const RESOURCE_NAME_MAX = 40

export interface DraftProposalInput {
  snapshot: VideoDraftSnapshot
  baseRevision: number
  durationSec: number
  rows: readonly AliasImageRow[]
  rationale: string
  ops: readonly DraftPatchOp[]
}

export type DraftProposalResult =
  { ok: true; proposal: VideoDraftProposal } | { ok: false; errors: string[] }

type ImageResolution =
  { ok: true; row: AliasImageRow; alias: string } | { ok: false; reason: string }

function resolveImage(rows: readonly AliasImageRow[], alias: string): ImageResolution {
  const parsed = parseVideoImageAlias(alias)
  if (!parsed) return { ok: false, reason: `图片别名 ${alias} 格式不对` }
  if (parsed.kind === VideoImageAliasKind.FIRST_FRAME)
    return { ok: false, reason: '首帧图只用于第一段，不能作为分镜配图' }
  if (parsed.kind === VideoImageAliasKind.PRODUCT_VIEW)
    return { ok: false, reason: '三视图设定图会自动附带，不能作为分镜配图' }
  const row = rows.find(
    item =>
      item.role === VideoReferenceRole.REFERENCE &&
      item.seq === parsed.seq &&
      videoImageAlias(item) === alias,
  )
  return row
    ? { ok: true, row, alias }
    : { ok: false, reason: `本任务没有图片 ${alias}，可能已删除` }
}

function resourceFor(
  catalog: readonly VideoShotResource[],
  row: AliasImageRow,
  alias: string,
  op: Extract<DraftPatchOp, { op: 'shot.bindImage' }>,
): VideoShotResource | string {
  const existing = catalog.find(item => item.imageId === row.id)
  if (existing) return existing
  const base = (op.name ?? row.name?.trim() ?? '').replace(/[\r\n\t]+/g, ' ').trim() || alias
  const clipped = Array.from(base).slice(0, RESOURCE_NAME_MAX).join('')
  const taken = (name: string) =>
    catalog.some(item => item.name === name && item.imageId !== row.id)
  let name = clipped
  if (taken(name)) {
    if (op.name) return `名称“${op.name}”已被其他图片使用`
    name = `${Array.from(clipped)
      .slice(0, RESOURCE_NAME_MAX - alias.length - 1)
      .join('')} ${alias}`
  }
  return { kind: op.kind ?? VideoResourceKind.PROP, name, imageId: row.id }
}

function pick<T extends object, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K> {
  const result = {} as Pick<T, K>
  for (const key of keys) result[key] = source[key]
  return result
}

const SCRIPT_FIELDS = ['title', 'script', 'videoPrompt', 'negativePrompt'] as const
const SETTING_FIELDS = [
  'clipAudio',
  'captionsEnabled',
  'clipSplitMode',
  'clipGuideMode',
  'clipResolution',
  'clipModel',
] as const

/** 补全 id、原值与配图资源；无法解析的项返回原因 */
function storeOp(
  op: DraftPatchOp,
  id: string,
  input: DraftProposalInput,
  catalog: readonly VideoShotResource[],
): StoredDraftPatchOp | string {
  const { snapshot } = input
  switch (op.op) {
    case DraftPatchOpKind.SCRIPT_UPDATE:
      return {
        ...op,
        id,
        before: pick(
          snapshot,
          SCRIPT_FIELDS.filter(field => op[field] !== undefined),
        ),
      }
    case DraftPatchOpKind.SHOT_UPDATE: {
      const shot = snapshot.shots[op.shot - 1]
      if (!shot) return `没有第 ${op.shot} 镜`
      return {
        ...op,
        id,
        before: {
          ...(op.visual !== undefined && { visual: shot.visual }),
          ...(op.caption !== undefined && { caption: shot.caption }),
          ...(op.omitProductSheet !== undefined && {
            omitProductSheet: Boolean(shot.omitProductSheet),
          }),
          ...(op.startNewGroup !== undefined && { startNewGroup: Boolean(shot.startNewGroup) }),
        },
      }
    }
    case DraftPatchOpKind.CLIP_SETTINGS_UPDATE:
      return {
        ...op,
        id,
        before: pick(
          snapshot,
          SETTING_FIELDS.filter(field => op[field] !== undefined),
        ),
      }
    case DraftPatchOpKind.SHOT_BIND_IMAGE: {
      const image = resolveImage(input.rows, op.image)
      if (!image.ok) return image.reason
      const resource = resourceFor(catalog, image.row, image.alias, op)
      return typeof resource === 'string' ? resource : { ...op, id, resource }
    }
    case DraftPatchOpKind.SHOT_UNBIND_IMAGE: {
      const image = resolveImage(input.rows, op.image)
      return image.ok ? { ...op, id, imageId: image.row.id } : image.reason
    }
    default:
      return { ...op, id }
  }
}

export function buildDraftProposal(input: DraftProposalInput): DraftProposalResult {
  const catalog = videoResourceCatalog(input.snapshot.shots)
  const errors: string[] = []
  const ops: StoredDraftPatchOp[] = []
  input.ops.forEach((op, index) => {
    const stored = storeOp(op, `o${index + 1}`, input, catalog)
    if (typeof stored === 'string')
      errors.push(`第 ${index + 1} 项（${describeDraftPatchOp(op)}）：${stored}`)
    else ops.push(stored)
  })
  if (errors.length) return { ok: false, errors }

  const proposal: VideoDraftProposal = {
    baseRevision: input.baseRevision,
    rationale: input.rationale,
    ops,
  }
  const preview = applyDraftPatch(input.snapshot, proposal, {
    currentRevision: input.baseRevision,
    durationSec: input.durationSec,
  })
  preview.results.forEach((result, index) => {
    const op = ops[index]
    if (!op) return
    const label = `第 ${index + 1} 项（${describeDraftPatchOp(op)}）`
    if (result.outcome !== DraftPatchOpOutcome.APPLIED)
      errors.push(`${label}：${result.reason ?? '不能应用'}`)
    else if (!result.changed) errors.push(`${label}：与当前草稿相同，不需要修改`)
  })
  if (preview.error) errors.push(`应用后的草稿不合法：${preview.error}`)
  return errors.length ? { ok: false, errors } : { ok: true, proposal }
}
