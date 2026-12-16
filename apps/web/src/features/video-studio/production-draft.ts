/**
 * @file 分镜制作草稿
 * @description 只暂存当前脚本的文字、时间、手动分组、资源关联和生成参数。媒体链接、付费重做选择与审核结论均从服务端或本次操作重新取得。服务端已保存内容变化或请求重置时，按最新内容计算草稿的下一状态。
 */
import {
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipResolution,
  VideoClipSplitMode,
  VIDEO_MAX_SHOTS,
  VIDEO_MAX_SHOT_VISUAL,
  VideoShotResourcesSchema,
  VideoEntryGuideSchema,
  type VideoGeneration,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { z } from 'zod'
import { toShotDrafts } from './shots'
import { initialClipSpec, initialClipModes } from './video-clips'

const DraftSchema = z.object({
  script: z.object({
    title: z.string(),
    script: z.string(),
    videoPrompt: z.string(),
    negativePrompt: z.string(),
  }),
  shots: z
    .array(
      z.object({
        endSec: z.number(),
        caption: z.string(),
        visual: z.string().max(VIDEO_MAX_SHOT_VISUAL),
        resources: VideoShotResourcesSchema.optional(),
        entryGuide: VideoEntryGuideSchema.optional(),
        startNewGroup: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(VIDEO_MAX_SHOTS),
  spec: z.object({ resolution: z.enum(VideoClipResolution), model: z.enum(VideoClipModel) }),
  modes: z.object({ splitMode: z.enum(VideoClipSplitMode), guideMode: z.enum(VideoClipGuideMode) }),
  audio: z.boolean(),
})
export type ProductionDraft = z.infer<typeof DraftSchema>
const SnapshotSchema = z.object({ baseline: z.string(), draft: DraftSchema })

export function savedProductionDraft(
  g: VideoGeneration,
  engine: VideoStudioMeta['clipEngine'],
): ProductionDraft {
  return {
    script: {
      title: g.title ?? '',
      script: g.script ?? '',
      videoPrompt: g.videoPrompt ?? '',
      negativePrompt: g.negativePrompt ?? '',
    },
    shots: toShotDrafts(g.shots, g.durationSec),
    spec: initialClipSpec(g, engine),
    modes: initialClipModes(g),
    audio: g.clipAudio,
  }
}

export function readProductionDraft(
  raw: string | null,
  baseline: string,
): ProductionDraft | undefined {
  if (!raw) return
  try {
    const snapshot = SnapshotSchema.parse(JSON.parse(raw))
    return snapshot.baseline === baseline ? snapshot.draft : undefined
  } catch {
    return undefined
  }
}

/** 本地草稿与服务端已保存内容的同步状态；base 是上次看到的已保存内容 */
export interface DraftSync {
  value: ProductionDraft
  base: string
  following: boolean
  resetting: boolean
}

/**
 * 服务端已保存内容变化或请求重置后的下一状态，无需变化时返回 undefined。
 * 重置在渲染时按最新的已保存内容执行：冲突弹窗等回调持有的是旧渲染的闭包，直接取当时的内容会载入过期版本。
 */
export function syncProductionDraft(
  state: DraftSync,
  saved: ProductionDraft,
): (DraftSync & { replaced: boolean }) | undefined {
  const savedJson = JSON.stringify(saved)
  const changed = state.base !== savedJson
  if (!changed && !state.resetting) return
  const replaced =
    state.resetting || (changed && (state.following || JSON.stringify(state.value) === state.base))
  return {
    value: replaced ? saved : state.value,
    base: savedJson,
    following: changed && replaced ? false : state.following,
    resetting: false,
    replaced,
  }
}
