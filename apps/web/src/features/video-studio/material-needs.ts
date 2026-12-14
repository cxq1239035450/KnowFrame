/**
 * @file 素材拓展展示规则
 * @description 素材拓展面板使用的纯函数：需求状态标签、是否需要轮询（含继续优化中的版本）、目标镜头选项（需实拍镜头不可选）、编辑中的需求行与保存请求的相互转换、保存前校验（与共享 schema 和服务端规则一致：目标镜头不能是需实拍、不能含实拍或待补充标记、名称不重复、条数上限）、还能生成的张数，以及轮询结果中新完成的需求（用于刷新参考图与分镜）。
 */
import {
  isLiveFootageShot,
  SaveVideoMaterialNeedsRequestSchema,
  type SaveVideoMaterialNeedsRequest,
  VIDEO_MAX_MATERIAL_NEEDS,
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoMaterialNeed,
  type VideoMaterialNeedSet,
  VideoMaterialNeedStatus,
  type VideoShot,
} from '@knowframe/shared'
import type { StatusBadge } from './generation-status'

export const MATERIAL_NEED_STATUS_META: Record<VideoMaterialNeedStatus, StatusBadge> = {
  [VideoMaterialNeedStatus.DRAFT]: { label: '待确认', color: 'default' },
  [VideoMaterialNeedStatus.QUEUED]: { label: '排队中', color: 'processing' },
  [VideoMaterialNeedStatus.GENERATING]: { label: '生成中', color: 'processing' },
  [VideoMaterialNeedStatus.COMPLETED]: { label: '已加入参考图', color: 'success' },
  [VideoMaterialNeedStatus.FAILED]: { label: '失败', color: 'error' },
}

const EDITABLE: readonly VideoMaterialNeedStatus[] = [
  VideoMaterialNeedStatus.DRAFT,
  VideoMaterialNeedStatus.FAILED,
]
const IN_FLIGHT: readonly VideoMaterialNeedStatus[] = [
  VideoMaterialNeedStatus.QUEUED,
  VideoMaterialNeedStatus.GENERATING,
]

export function isEditableNeed(need: Pick<VideoMaterialNeed, 'status'>): boolean {
  return EDITABLE.includes(need.status)
}

export function isInFlightNeed(need: Pick<VideoMaterialNeed, 'status'>): boolean {
  return IN_FLIGHT.includes(need.status)
}

export function shouldPollMaterialNeeds(set: VideoMaterialNeedSet | undefined): boolean {
  return Boolean(
    set &&
    (set.proposing ||
      set.items.some(
        item =>
          isInFlightNeed(item) || item.versions.some(version => IN_FLIGHT.includes(version.status)),
      )),
  )
}

export interface MaterialShotOption {
  value: number
  label: string
  disabled: boolean
}

export function materialShotOptions(
  shots: readonly Pick<VideoShot, 'visual'>[],
): MaterialShotOption[] {
  return shots.map((shot, index) => {
    const live = isLiveFootageShot(shot)
    return { value: index, label: `镜头 ${index + 1}${live ? '（需实拍）' : ''}`, disabled: live }
  })
}

/** 编辑中的一项：key 只用于列表渲染，新增项没有 id */
export interface MaterialNeedRow {
  key: string
  id?: string
  shotIndexes: number[]
  purpose: string
  prompt: string
  name: string
}

export function toNeedRows(set: VideoMaterialNeedSet | undefined): MaterialNeedRow[] {
  return (set?.items ?? []).filter(isEditableNeed).map(item => ({
    key: item.id,
    id: item.id,
    shotIndexes: item.shotIndexes,
    purpose: item.purpose,
    prompt: item.prompt,
    name: item.name,
  }))
}

/** 服务端待确认项的签名：变化时（例如 Agent 分析完成）重新载入编辑区 */
export function editableSignature(set: VideoMaterialNeedSet | undefined): string {
  return (set?.items ?? [])
    .filter(isEditableNeed)
    .map(item => `${item.id}@${item.updatedAt}`)
    .join('|')
}

export function needRowsChanged(
  rows: readonly MaterialNeedRow[],
  set: VideoMaterialNeedSet | undefined,
): boolean {
  const strip = (items: readonly MaterialNeedRow[]) =>
    JSON.stringify(
      items.map(({ id, shotIndexes, purpose, prompt, name }) => [
        id,
        shotIndexes,
        purpose,
        prompt,
        name,
      ]),
    )
  return strip(rows) !== strip(toNeedRows(set))
}

export type SaveRequestResult =
  { ok: true; value: SaveVideoMaterialNeedsRequest } | { ok: false; error: string }

export function buildSaveRequest(
  rows: readonly MaterialNeedRow[],
  shots: readonly Pick<VideoShot, 'visual'>[],
  inFlight: number,
): SaveRequestResult {
  if (rows.length + inFlight > VIDEO_MAX_MATERIAL_NEEDS)
    return { ok: false, error: `未完成的素材需求最多 ${VIDEO_MAX_MATERIAL_NEEDS} 项` }
  for (const [index, row] of rows.entries()) {
    const label = row.name.trim() || `第 ${index + 1} 项`
    if (!row.shotIndexes.length) return { ok: false, error: `“${label}”请选择目标镜头` }
    const live = row.shotIndexes.find(shot => !shots[shot] || isLiveFootageShot(shots[shot]))
    if (live !== undefined)
      return { ok: false, error: `“${label}”的镜头 ${live + 1} 不存在或需实拍，不能使用 AI 图` }
  }
  const parsed = SaveVideoMaterialNeedsRequestSchema.safeParse({
    items: rows.map(({ id, shotIndexes, purpose, prompt, name }) => ({
      ...(id && { id }),
      shotIndexes: [...shotIndexes].sort((a, b) => a - b),
      purpose,
      prompt,
      name,
    })),
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const row = typeof issue?.path[1] === 'number' ? rows[issue.path[1]] : undefined
    const field = FIELD_LABELS[String(issue?.path[2] ?? '')]
    const where = row ? `“${row.name.trim() || '未命名'}”的${field ?? '内容'}` : ''
    return { ok: false, error: `${where}${where ? '：' : ''}${issueText(issue)}` }
  }
  return { ok: true, value: parsed.data }
}

const FIELD_LABELS: Record<string, string> = {
  name: '名称',
  purpose: '用途',
  prompt: '提示词',
  shotIndexes: '目标镜头',
}

function issueText(issue: { code: string; message: string } | undefined): string {
  if (!issue) return '内容不合法'
  if (issue.code === 'too_small') return '不能为空'
  if (issue.code === 'too_big') return '内容过长'
  if (issue.code === 'invalid_format') return '不能换行'
  return issue.message
}

/** 还能生成的张数：参考图上限减去已有参考图与排队中的项 */
export function remainingMaterialSlots(
  referenceCount: number,
  set: VideoMaterialNeedSet | undefined,
): number {
  const inFlight = (set?.items ?? []).filter(isInFlightNeed).length
  return Math.max(0, VIDEO_MAX_REFERENCE_IMAGES - referenceCount - inFlight)
}

/** 上一次轮询仍在排队或生成、这一次已完成的需求 id */
export function newlyCompleted(
  previous: VideoMaterialNeedSet | undefined,
  next: VideoMaterialNeedSet | undefined,
): string[] {
  if (!previous || !next) return []
  const wasRunning = new Set(previous.items.filter(isInFlightNeed).map(item => item.id))
  return next.items
    .filter(item => wasRunning.has(item.id) && item.status === VideoMaterialNeedStatus.COMPLETED)
    .map(item => item.id)
}
