/**
 * @file 脚本要点纯函数
 * @description 前后端共用的对话创建脚本规则：合并 Agent 的要点提案（自由创作时清除外贸字段）、检查创建前缺少的内容、把选定的创意方向与补充要求组成写入脚本提示词的创意要点，以及转换为新建生成任务请求并按同一 schema 校验。
 */
import { VIDEO_MAX_CREATIVE_BRIEF } from './constants/video-brief.constants'
import { VideoBriefFieldSource } from './enums/video-brief.enum'
import { VideoClipGuideMode } from './enums/video-clip.enum'
import { VideoContentTemplate } from './enums/video-content-template.enum'
import type {
  VideoBriefFieldKey,
  VideoBriefFields,
  VideoBriefState,
  VideoCreativeDirection,
} from './schemas/video-brief.schema'
import {
  type CreateVideoGenerationRequest,
  CreateVideoGenerationRequestSchema,
} from './schemas/video-studio.schema'

const TRADE_FIELDS: readonly VideoBriefFieldKey[] = [
  'presetId',
  'contentDirection',
  'primaryFormat',
  'pace',
  'tone',
  'cameraMotion',
  'targetBuyer',
  'coreMessage',
  'ctaId',
]

export interface VideoBriefPatchResult {
  state: VideoBriefState
  changed: VideoBriefFieldKey[]
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** 合并要点修改并记录来源；改为自由创作时同时清除外贸字段 */
export function applyVideoBriefPatch(
  state: VideoBriefState,
  set: VideoBriefFields,
  source: VideoBriefFieldSource = VideoBriefFieldSource.CHAT,
): VideoBriefPatchResult {
  const fields: Record<string, unknown> = { ...state.fields }
  const sources = { ...state.sources }
  const changed: VideoBriefFieldKey[] = []
  for (const key of Object.keys(set) as VideoBriefFieldKey[]) {
    const value = set[key]
    if (value === undefined || sameValue(fields[key], value)) continue
    fields[key] = value
    sources[key] = source
    changed.push(key)
  }
  if (fields.contentTemplate === VideoContentTemplate.FREE) {
    for (const key of TRADE_FIELDS) {
      if (fields[key] === undefined) continue
      delete fields[key]
      delete sources[key]
      // 本次新加又被清除的外贸字段不算修改；原有字段被清除才算
      const existed = state.fields[key] !== undefined
      const index = changed.indexOf(key)
      if (!existed && index >= 0) changed.splice(index, 1)
      else if (existed && index < 0) changed.push(key)
    }
  }
  return { state: { ...state, fields: fields as VideoBriefFields, sources }, changed }
}

/** 创建前还缺少的内容，空数组表示可以创建 */
export function findMissingVideoBriefItems(state: VideoBriefState): string[] {
  const missing: string[] = []
  if (!state.fields.inputText?.trim() && !state.hasImage) missing.push('文案或产品原图至少提供一项')
  if (state.fields.clipGuideMode === VideoClipGuideMode.FIRST_FRAME && !state.hasFirstFrame) {
    missing.push('首帧模式需要上传首帧图')
  }
  if (
    state.fields.contentTemplate === VideoContentTemplate.TRADE_PRODUCT &&
    !state.fields.presetId
  ) {
    missing.push('外贸产品需要选择外贸预设')
  }
  return missing
}

export function describeCreativeDirection(direction: VideoCreativeDirection): string {
  return [
    `创意方向：${direction.title}`,
    `开头：${direction.hook}`,
    `结构：${direction.structure.map((step, index) => `${index + 1}. ${step}`).join('；')}`,
    ...(direction.sellingPoints.length ? [`卖点顺序：${direction.sellingPoints.join('、')}`] : []),
    `预估镜头数：${direction.shotCount}`,
  ].join('\n')
}

/** 写入生成任务的创意要点：选定的创意方向在前，补充要求在后；都没有时为 undefined */
export function composeCreativeBrief(state: VideoBriefState): string | undefined {
  const direction = state.directions.find(item => item.id === state.selectedDirectionId)
  const parts = [
    ...(direction ? [describeCreativeDirection(direction)] : []),
    ...(state.fields.creativeBrief?.trim()
      ? [`补充要求：${state.fields.creativeBrief.trim()}`]
      : []),
  ]
  if (!parts.length) return
  return parts.join('\n').slice(0, VIDEO_MAX_CREATIVE_BRIEF)
}

/** 新建生成任务的字段（不含图片文件与企业画像），未填的字段省略，由 schema 取默认值 */
export function toVideoBriefCreateFields(state: VideoBriefState): Record<string, unknown> {
  const entries = Object.entries({ ...state.fields, creativeBrief: composeCreativeBrief(state) })
  return Object.fromEntries(
    entries.filter(
      ([, value]) =>
        value !== undefined && value !== '' && !(Array.isArray(value) && !value.length),
    ),
  )
}

export type VideoBriefValidation =
  { ok: true; request: CreateVideoGenerationRequest } | { ok: false; issues: string[] }

/** 按新建生成任务的 schema 校验要点，并合并创建前缺少的内容 */
export function validateVideoBrief(state: VideoBriefState): VideoBriefValidation {
  const missing = findMissingVideoBriefItems(state)
  const parsed = CreateVideoGenerationRequestSchema.safeParse(toVideoBriefCreateFields(state))
  const issues = [
    ...missing,
    ...(parsed.success
      ? []
      : parsed.error.issues.map(issue => `${issue.path.join('.') || '要点'}：${issue.message}`)),
  ]
  if (issues.length || !parsed.success) return { ok: false, issues }
  return { ok: true, request: parsed.data }
}
