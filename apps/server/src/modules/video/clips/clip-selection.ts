/**
 * @file 镜头计划匹配
 * @description 预估和执行按镜头范围、输入快照与图片内容匹配素材，按首镜核对提交授权。预估从历史快照识别补边缓存，不调用存储、FFmpeg 或生成服务。
 */
import {
  VideoClipPlanAction,
  type VideoClipPlan,
  VideoClipStatus,
  videoSegmentLabel,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import {
  compatibleVideoGenRequests,
  VideoGenRequestSchema,
  type VideoGenRequest,
} from '@integrations/video-gen/video-gen.port'
import { sha256 } from '@utils/hash.util'
import type { VideoClipEntity } from '../entities/video-clip.entity'
import { paddedImageKey, type ClipImageRef, type ClipPlanAssets } from './clip-plan'

export interface ClipSelection {
  newId?: string
  shotIndex: number
  request: VideoClipEntity['request']
  latest?: VideoClipEntity
  action: VideoClipPlanAction
}

export function previewImageRefs(
  generationId: string,
  assets: ClipPlanAssets,
  rows: VideoClipEntity[],
): ClipPlanAssets {
  // 补边缓存的 key 来自原图内容哈希。同一原图的补边结果在同一任务中固定，首次使用时必然没有可复用镜头。
  const known = new Map<string, ClipImageRef>()
  for (const { request } of rows) {
    for (const ref of [request.firstFrame, ...(request.references ?? [])]) {
      if (ref && !known.has(ref.key)) known.set(ref.key, ref)
    }
  }
  const fitted = (ref: ClipImageRef): ClipImageRef =>
    known.get(paddedImageKey(generationId, ref)) ?? ref
  return {
    ...assets,
    ...(assets.sheet && { sheet: fitted(assets.sheet) }),
    references: assets.references.map(fitted),
    ...(assets.firstFrame && { firstFrame: fitted(assets.firstFrame) }),
  }
}

function actionOf(
  clip: VideoClipEntity | undefined,
  redoIds: readonly string[],
): VideoClipPlanAction {
  if (!clip) return VideoClipPlanAction.CREATE
  switch (clip.status) {
    case VideoClipStatus.FAILED:
      return redoIds.includes(clip.id) ? VideoClipPlanAction.REDO : VideoClipPlanAction.FAILED
    case VideoClipStatus.SUCCEEDED:
      if (redoIds.includes(clip.id)) return VideoClipPlanAction.REDO
      return clip.storageKey ? VideoClipPlanAction.REUSE : VideoClipPlanAction.RESUME
    case VideoClipStatus.PENDING:
      // 已入库但尚未向服务商提交，仍可能产生新费用。
      return clip.externalId ? VideoClipPlanAction.RESUME : VideoClipPlanAction.CREATE
    case VideoClipStatus.UNKNOWN:
    case VideoClipStatus.SUBMITTING:
      return VideoClipPlanAction.UNKNOWN
    case VideoClipStatus.GENERATED:
    case VideoClipStatus.RUNNING:
      return VideoClipPlanAction.RESUME
  }
}

function contentOf(request: VideoGenRequest): string {
  // 同一张图再次上传会生成新的存储地址。快照仍保留原地址供恢复使用，匹配时仅忽略地址。
  const { firstFrame, references, ...spec } = request
  const identity = ({ sha256, extension }: ClipImageRef): [string, string] => [sha256, extension]
  return JSON.stringify([spec, firstFrame && identity(firstFrame), references?.map(identity)])
}

/** 历史记录按创建时间倒序，优先恢复最新一次等价提交，包含待核对的任务。 */
export function selectClip(
  shotIndex: number,
  request: VideoClipEntity['request'],
  rows: VideoClipEntity[],
  redoIds: readonly string[],
): ClipSelection {
  const snapshots = compatibleVideoGenRequests(request)
  const hashes = snapshots.map(snapshot => sha256(Buffer.from(JSON.stringify(snapshot))))
  // 分组范围独立校验，去除业务字段后再按模型参数与图片内容比较。
  const content = snapshots.map(snapshot => contentOf(VideoGenRequestSchema.parse(snapshot)))
  const latest = rows.find(row => {
    if (row.shotIndex !== shotIndex || row.request.shotEndIndex !== request.shotEndIndex)
      return false
    if (row.request.previousClipId !== request.previousClipId) return false
    if (hashes.includes(row.inputHash)) return true
    if (!request.firstFrame && !request.references) return false
    // jsonb 读取后字段顺序可能不同，和适配器一样通过 schema 重新规整。
    const saved = VideoGenRequestSchema.safeParse(row.request)
    if (!saved.success) return false
    if (request.previousClipId) {
      // 运行时已将末帧摘要换成真实文件哈希。按同一前段版本和截点还原计划身份，避免普通参考图迁移后重复计费。
      const source = saved.data.firstFrame ?? saved.data.references?.at(-1)
      const planned = request.firstFrame ?? request.references?.at(-1)
      if (!source || !planned || source.key !== planned.key) return false
      source.sha256 = planned.sha256
    }
    return content.includes(contentOf(saved.data))
  })
  return { shotIndex, request, latest, action: actionOf(latest, redoIds) }
}

export function clipPlanView(selections: ClipSelection[]): VideoClipPlan {
  return {
    items: selections.map(({ shotIndex, request, latest, action }) => ({
      shotIndex,
      ...(request.shotEndIndex !== undefined && { shotEndIndex: request.shotEndIndex }),
      durationSec: request.durationSec,
      action,
      clipId: latest?.id ?? null,
    })),
  }
}

export function assertNewShotApproved(
  shotIndex: number,
  approved?: number[],
  shotEndIndex?: number,
): void {
  if (approved !== undefined && !approved.includes(shotIndex)) {
    const label = videoSegmentLabel({ shotIndex, shotEndIndex })
    throw BusinessException.invalidState(
      label + ' 需要新提交，超出已确认的生成范围，请重新预览镜头计划后再确认。',
    )
  }
}

export function assertClipPlanReady(
  plan: VideoClipPlan,
  approved?: number[],
  detail?: string | null,
): void {
  let seconds = 0
  for (const { action, shotIndex, shotEndIndex, durationSec } of plan.items) {
    if (action === VideoClipPlanAction.CREATE || action === VideoClipPlanAction.REDO) {
      assertNewShotApproved(shotIndex, approved, shotEndIndex)
      seconds += durationSec
    }
  }
  if (plan.maxNewSeconds !== undefined && seconds > plan.maxNewSeconds)
    throw BusinessException.invalidState(
      '本次新增 ' +
        seconds +
        ' 秒，超过企业单次生成上限 ' +
        plan.maxNewSeconds +
        ' 秒，请缩短计划或调整企业预算',
    )
  const failed = plan.items.filter(item => item.action === VideoClipPlanAction.FAILED)
  if (!failed.length) return
  const labels = failed.map(videoSegmentLabel)
  throw BusinessException.invalidState(
    labels.join('、') + ' 上次生成失败，请勾选重做后再次提交。' + (detail ?? ''),
  )
}
