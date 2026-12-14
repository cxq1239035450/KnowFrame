/**
 * @file 分镜制作草稿
 * @description 只暂存当前脚本的文字、时间、手动分组、资源关联和生成参数。媒体链接、付费重做选择与审核结论均从服务端或本次操作重新取得。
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
