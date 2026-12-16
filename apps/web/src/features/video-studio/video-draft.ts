/**
 * @file 草稿保存与历史版本展示
 * @description 由分镜页当前内容组装手动保存草稿的请求（只保留脚本、分镜与镜头生成设置，附带轮次与草稿版本号），识别草稿版本冲突错误，以及历史版本来源与内容的展示文字。纯函数，不发请求。
 */
import {
  ErrorCode,
  type RenderVideoRequest,
  type SaveVideoDraftRequest,
  type VideoDraftSnapshot,
  VideoDraftSource,
  type VideoGeneration,
} from '@knowframe/shared'
import { ApiError } from '@/lib/request'

export const DRAFT_SOURCE_LABEL: Record<VideoDraftSource, string> = {
  [VideoDraftSource.SCRIPT]: '生成脚本',
  [VideoDraftSource.REVISION]: '定向优化',
  [VideoDraftSource.MANUAL]: '手动保存',
  [VideoDraftSource.REVIEW]: '送审',
  [VideoDraftSource.RENDER]: '生成镜头',
  [VideoDraftSource.MATERIAL]: '素材绑定',
  [VideoDraftSource.CHARACTER]: '角色绑定',
  [VideoDraftSource.RESTORE]: '恢复版本',
  [VideoDraftSource.COPILOT]: '创作助手',
}

/** 旧服务端不返回草稿版本号时不提供保存与历史 */
export function supportsDraftHistory(g: Pick<VideoGeneration, 'draftRevision'>): boolean {
  return g.draftRevision !== undefined
}

export function buildDraftSaveBody(
  g: Pick<VideoGeneration, 'attempt' | 'draftRevision'>,
  body: RenderVideoRequest,
): SaveVideoDraftRequest | undefined {
  if (g.draftRevision === undefined) return undefined
  const {
    parallelism: _parallelism,
    autoEdit: _autoEdit,
    regenerateClipIds: _regenerate,
    approvedNewShotIndices: _approved,
    ...draft
  } = body
  return { ...draft, attempt: g.attempt, draftRevision: g.draftRevision }
}

export function isDraftConflict(error: unknown): boolean {
  return error instanceof ApiError && error.errorCode === ErrorCode.DRAFT_REVISION_CONFLICT
}

/** 历史版本列表中的一行内容提要 */
export function describeSnapshot(snapshot: VideoDraftSnapshot): string {
  const title = snapshot.title?.trim() || '未命名'
  return `${title} · ${snapshot.shots.length} 个镜头`
}

/** 历史版本与当前草稿逐项对比，列出不同的部分 */
export function snapshotDifferences(
  snapshot: VideoDraftSnapshot,
  current: Pick<VideoGeneration, 'title' | 'script' | 'videoPrompt' | 'negativePrompt' | 'shots'>,
): string[] {
  const differences: string[] = []
  if ((snapshot.title ?? '') !== (current.title ?? '')) differences.push('标题')
  if ((snapshot.script ?? '') !== (current.script ?? '')) differences.push('脚本')
  if ((snapshot.videoPrompt ?? '') !== (current.videoPrompt ?? '')) differences.push('画面提示词')
  if ((snapshot.negativePrompt ?? '') !== (current.negativePrompt ?? ''))
    differences.push('负面提示词')
  if (snapshot.shots.length !== current.shots.length)
    differences.push(`镜头数 ${current.shots.length} → ${snapshot.shots.length}`)
  else {
    const changed = snapshot.shots.filter((shot, index) => {
      const other = current.shots[index]
      return (
        !other ||
        shot.visual !== other.visual ||
        shot.caption !== other.caption ||
        shot.startSec !== other.startSec ||
        shot.endSec !== other.endSec ||
        JSON.stringify(shot.resources ?? []) !== JSON.stringify(other.resources ?? [])
      )
    }).length
    if (changed) differences.push(`${changed} 个镜头`)
  }
  return differences
}
