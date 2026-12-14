/**
 * @file 素材图版本展示规则
 * @description 素材拓展“继续优化”使用的纯函数：版本按版本号排序、版本状态标签、是否有版本在排队或生成中、不能继续优化的原因（未完成、参考图已删除、新版本生成中、版本已达上限）、不能采用或删除某个版本的原因（任务执行中、未完成、已采用），以及修改说明的校验（与共享 schema 一致）。
 */
import {
  RefineVideoMaterialNeedRequestSchema,
  VIDEO_MAX_MATERIAL_VERSIONS,
  type VideoMaterialNeed,
  VideoMaterialNeedStatus,
  type VideoMaterialVersion,
} from '@knowframe/shared'
import type { StatusBadge } from './generation-status'

export const MATERIAL_VERSION_STATUS_META: Record<VideoMaterialNeedStatus, StatusBadge> = {
  [VideoMaterialNeedStatus.DRAFT]: { label: '待生成', color: 'default' },
  [VideoMaterialNeedStatus.QUEUED]: { label: '排队中', color: 'processing' },
  [VideoMaterialNeedStatus.GENERATING]: { label: '生成中', color: 'processing' },
  [VideoMaterialNeedStatus.COMPLETED]: { label: '已完成', color: 'success' },
  [VideoMaterialNeedStatus.FAILED]: { label: '失败', color: 'error' },
}

export function sortedVersions(need: Pick<VideoMaterialNeed, 'versions'>): VideoMaterialVersion[] {
  return [...need.versions].sort((a, b) => a.version - b.version)
}

export function isVersionInFlight(version: Pick<VideoMaterialVersion, 'status'>): boolean {
  return (
    version.status === VideoMaterialNeedStatus.QUEUED ||
    version.status === VideoMaterialNeedStatus.GENERATING
  )
}

export function hasVersionInFlight(need: Pick<VideoMaterialNeed, 'versions'>): boolean {
  return need.versions.some(isVersionInFlight)
}

/** 不能继续优化的原因；可以时返回 undefined */
export function refineBlockReason(
  need: Pick<VideoMaterialNeed, 'status' | 'imageUrl' | 'versions'>,
): string | undefined {
  if (need.status !== VideoMaterialNeedStatus.COMPLETED) return '素材生成完成后才能继续优化'
  if (!need.imageUrl) return '参考图已删除，不能继续优化'
  if (hasVersionInFlight(need)) return '新版本正在生成，完成后才能再次优化'
  if (need.versions.length >= VIDEO_MAX_MATERIAL_VERSIONS)
    return `最多保留 ${VIDEO_MAX_MATERIAL_VERSIONS} 个版本，请先删除不需要的版本`
  return undefined
}

/** 不能采用某个版本的原因；已采用的版本也返回原因 */
export function adoptBlockReason(
  version: Pick<VideoMaterialVersion, 'status' | 'adopted'>,
  locked: boolean,
): string | undefined {
  if (version.adopted) return '已是当前采用的版本'
  if (version.status !== VideoMaterialNeedStatus.COMPLETED) return '版本生成完成后才能采用'
  if (locked) return '任务执行中不能切换版本，请等待完成'
  return undefined
}

export function canDeleteVersion(
  version: Pick<VideoMaterialVersion, 'status' | 'adopted'>,
): boolean {
  return !version.adopted && !isVersionInFlight(version)
}

export type InstructionResult = { ok: true; value: string } | { ok: false; error: string }

export function checkRefineInstruction(text: string): InstructionResult {
  const parsed = RefineVideoMaterialNeedRequestSchema.safeParse({ instruction: text })
  if (parsed.success) return { ok: true, value: parsed.data.instruction }
  const issue = parsed.error.issues[0]
  if (issue?.code === 'too_small') return { ok: false, error: '请填写修改说明' }
  if (issue?.code === 'too_big') return { ok: false, error: '修改说明过长' }
  return { ok: false, error: issue?.message ?? '修改说明不合法' }
}
