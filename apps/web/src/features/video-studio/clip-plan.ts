/**
 * @file 生成前镜头清单展示
 * @description 根据服务端的镜头计划汇总时长和新提交范围。仅已保存和明确失败的镜头允许手工重做，未决请求不能授权重付。
 */
import {
  type VideoClipPlanItem,
  VideoClipPlanAction as Action,
  type VideoClipPlan,
} from '@knowframe/shared'

export const PLAN_LABELS: Record<Action, string> = {
  create: '新生成',
  reuse: '复用已有素材',
  resume: '继续已有任务',
  redo: '重新生成',
  failed: '上次失败',
  unknown: '结果待核对',
}

export function selectableClip(item: VideoClipPlanItem): boolean {
  return (
    item.clipId !== null &&
    (item.action === Action.REUSE || item.action === Action.FAILED || item.action === Action.REDO)
  )
}

export function clipPlanSummary(
  plan: VideoClipPlan,
  selected: readonly string[],
): {
  regenerateClipIds: string[]
  approvedNewShotIndices: number[]
  sourceSeconds: number
  create: number
  reuse: number
  pending: number
  failed: number
  unknown: number
} {
  const regenerateClipIds: string[] = []
  const approvedNewShotIndices: number[] = []
  let sourceSeconds = 0
  let create = 0,
    reuse = 0,
    pending = 0,
    failed = 0,
    unknown = 0
  for (const item of plan.items) {
    sourceSeconds += item.durationSec
    if (selectableClip(item) && item.clipId && selected.includes(item.clipId)) {
      regenerateClipIds.push(item.clipId)
      approvedNewShotIndices.push(item.shotIndex)
      continue
    }
    switch (item.action) {
      case Action.CREATE:
        approvedNewShotIndices.push(item.shotIndex)
        create++
        break
      case Action.REUSE:
        reuse++
        break
      case Action.FAILED:
        failed++
        break
      case Action.UNKNOWN:
        unknown++
        break
      case Action.RESUME:
        pending++
        break
      case Action.REDO:
        if (item.clipId) {
          regenerateClipIds.push(item.clipId)
          approvedNewShotIndices.push(item.shotIndex)
        }
        break
    }
  }
  return {
    regenerateClipIds,
    approvedNewShotIndices,
    sourceSeconds,
    create,
    reuse,
    pending,
    failed,
    unknown,
  }
}
