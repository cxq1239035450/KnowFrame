/**
 * @file 生成任务草稿纯函数
 * @description 从生成任务取出草稿快照（脚本、分镜、提示词与镜头生成设置），判断一次写入是否真正改动了草稿并给出草稿版本号自增表达式，按请求与任务现有设置解析镜头生成设置，以及草稿版本冲突的统一错误。所有写草稿的路径共用这里的判断，保证只有内容变化才产生新版本。
 */
import { HttpStatus } from '@nestjs/common'
import {
  ErrorCode,
  type RenderVideoRequest,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoDraftSnapshot,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'

export type DraftFields = Pick<
  VideoGenerationEntity,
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
>

export type ClipOptions = Pick<
  VideoDraftSnapshot,
  | 'clipAudio'
  | 'captionsEnabled'
  | 'clipResolution'
  | 'clipModel'
  | 'clipSplitMode'
  | 'clipGuideMode'
>

export function draftSnapshotOf(source: DraftFields): VideoDraftSnapshot {
  return {
    title: source.title,
    script: source.script,
    shots: source.shots,
    videoPrompt: source.videoPrompt,
    negativePrompt: source.negativePrompt,
    clipAudio: source.clipAudio ?? false,
    captionsEnabled: source.captionsEnabled ?? true,
    clipResolution: source.clipResolution ?? null,
    clipModel: source.clipModel ?? null,
    clipSplitMode: source.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
    clipGuideMode: source.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
  }
}

// jsonb 读回的对象键顺序与写入时不同，比较前按键排序，避免把同一内容判为改动。
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** patch 中出现的草稿字段是否改变了当前草稿；未出现或为 undefined 的字段视为不变 */
export function changesDraft(current: DraftFields, patch: Partial<DraftFields>): boolean {
  const defined = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as Partial<DraftFields>
  return (
    stableJson(draftSnapshotOf(current)) !== stableJson(draftSnapshotOf({ ...current, ...defined }))
  )
}

/** 写入草稿时随更新一起执行的版本号自增；内容没有变化时返回空对象 */
export function draftRevisionBump(
  current: DraftFields,
  patch: Partial<DraftFields>,
): { draftRevision?: () => string } {
  return changesDraft(current, patch) ? { draftRevision: () => '"draft_revision" + 1' } : {}
}

/** 请求携带的草稿版本号与当前不一致：其他页面保存过，或素材、角色自动绑定改了分镜 */
export function draftConflict(): BusinessException {
  return new BusinessException(
    ErrorCode.DRAFT_REVISION_CONFLICT,
    '草稿在你编辑期间已被更新（其他页面保存或系统自动绑定素材），请刷新后再提交',
    HttpStatus.CONFLICT,
  )
}

/** 请求未提供的镜头生成设置沿用任务现有设置 */
export function resolveClipOptions(
  edits: Pick<
    RenderVideoRequest,
    | 'clipAudio'
    | 'captionsEnabled'
    | 'clipResolution'
    | 'clipModel'
    | 'clipSplitMode'
    | 'clipGuideMode'
  >,
  generation: DraftFields,
): ClipOptions {
  return {
    clipAudio: edits.clipAudio ?? generation.clipAudio ?? false,
    captionsEnabled: edits.captionsEnabled ?? generation.captionsEnabled ?? true,
    clipResolution: edits.clipResolution ?? generation.clipResolution ?? null,
    clipModel: edits.clipModel ?? generation.clipModel ?? null,
    clipSplitMode: edits.clipSplitMode ?? generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
    clipGuideMode:
      edits.clipGuideMode ?? generation.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
  }
}
