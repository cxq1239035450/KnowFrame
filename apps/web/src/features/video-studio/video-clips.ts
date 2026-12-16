/**
 * @file 镜头素材展示规则
 * @description 镜头规格、付费确认与素材状态展示，生成参数不携带剪辑选项。引导方式按用户所选原样提交，首帧起拍缺少首帧图时明确标出问题，不静默改用参考图。
 */
import {
  type RenderVideoRequest,
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipResolution,
  type VideoClipSplitMode,
  type VideoClipSegment,
  VIDEO_GROUP_TARGET_SEC,
  VIDEO_GROUP_MAX_SEC,
  type VideoClipStatus,
  type VideoClip,
  type VideoGeneration,
  type VideoStudioMeta,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { matchesRange } from './clip-segments'

export const CLIP_STATUS_LABELS: Record<VideoClipStatus, string> = {
  pending: '等待提交',
  submitting: '正在提交',
  running: '生成中',
  generated: '保存素材中',
  succeeded: '素材已保存',
  failed: '生成失败',
  unknown: '结果待核对',
}

export const CLIP_RESOLUTION_LABELS: Record<VideoClipResolution, string> = {
  '480P': '480P 标清',
  '720P': '720P 高清',
  '1080P': '1080P 全高清',
}

export const CLIP_MODEL_LABELS: Record<VideoClipModel, string> = {
  happywan: 'HappyWan 标准',
  'happywan-prime': 'HappyWan Prime 增强',
}

export const CLIP_RESOLUTION_OPTIONS = Object.values(VideoClipResolution).map(value => ({
  value,
  label: CLIP_RESOLUTION_LABELS[value],
}))

export const CLIP_MODEL_OPTIONS = Object.values(VideoClipModel).map(value => ({
  value,
  label: CLIP_MODEL_LABELS[value],
}))

export interface ClipSpec {
  resolution: VideoClipResolution
  model: VideoClipModel
}

/** 任务已选规格优先，其次服务端默认值 */
export function initialClipSpec(
  generation: VideoGeneration,
  engine: VideoStudioMeta['clipEngine'],
): ClipSpec {
  return {
    resolution: generation.clipResolution ?? engine?.defaultResolution ?? VideoClipResolution.P720,
    model: generation.clipModel ?? engine?.defaultModel ?? VideoClipModel.HAPPYWAN,
  }
}

export function formatClipSpec(spec: Pick<VideoClip, 'resolution' | 'model'>): string {
  const parts = [spec.resolution, spec.model && CLIP_MODEL_LABELS[spec.model]].filter(Boolean)
  return parts.length ? parts.join(' · ') : '—'
}

/** 同一首镜可有不同的末镜，旧分段只能作为历史版本展示。 */
export function latestClips(clips: VideoClip[], segments?: VideoClipSegment[]): VideoClip[] {
  const latest = new Map<string, VideoClip>()
  for (const clip of [...clips].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (segments?.length && !segments.some(segment => matchesRange(clip, segment))) continue
    const key = clip.shotIndex + '-' + (clip.shotEndIndex ?? clip.shotIndex)
    if (!latest.has(key)) latest.set(key, clip)
  }
  return [...latest.values()].sort(
    (a, b) =>
      a.shotIndex - b.shotIndex ||
      (a.shotEndIndex ?? a.shotIndex) - (b.shotEndIndex ?? b.shotIndex),
  )
}

export function clipShotLabel(shotIndex: number): string {
  return shotIndex === WHOLE_VIDEO_SHOT_INDEX ? '整段' : String(shotIndex + 1)
}

export interface ClipModeMeta {
  label: string
  description: string
}

export const CLIP_SPLIT_MODE_META: Record<VideoClipSplitMode, ClipModeMeta> = {
  smart: {
    label: '智能分组（推荐）',
    description: `相邻短镜头一起生成，下一段参考上一段末镜的画面描述。每段约 ${VIDEO_GROUP_TARGET_SEC} 秒，合并最长 ${VIDEO_GROUP_MAX_SEC} 秒。场景参考图切换或正文过长时自动分段。`,
  },
  per_shot: {
    label: '逐镜头',
    description: '每个镜头单独生成，适合分镜差异大、需要逐镜重做的视频。',
  },
  single: {
    label: '整段一次生成',
    description: '全部分镜写入同一条提示词。适合连续动作，修改任何一镜都需重做整段。',
  },
}

export const CLIP_GUIDE_MODE_META: Record<VideoClipGuideMode, ClipModeMeta> = {
  reference: {
    label: '参考图保持一致',
    description: '各段都使用三视图设定图与参考图，产品和人物外观更稳定；开头画面由模型生成。',
  },
  first_frame: {
    label: '首帧起拍',
    description:
      '用上传的首帧图作为视频开头画面。第 1 段只用首帧，不用三视图与参考图，外观一致性可能下降。',
  },
}

export interface ClipModes {
  splitMode: VideoClipSplitMode
  guideMode: VideoClipGuideMode
}

export function initialClipModes(
  generation: Pick<VideoGeneration, 'clipSplitMode' | 'clipGuideMode'>,
): ClipModes {
  return { splitMode: generation.clipSplitMode, guideMode: generation.clipGuideMode }
}

export const MISSING_FIRST_FRAME_LABEL = '首帧起拍（缺少首帧图）'
export const MISSING_FIRST_FRAME_ISSUE =
  '首帧起拍需要首帧图：请在素材准备中上传首帧图，或切换为参考图保持一致。'

export interface GuideModeState {
  label: string
  /** 首帧起拍但没有首帧图，服务端会拒绝审核与生成 */
  missingFirstFrame: boolean
}

export function guideModeState(mode: VideoClipGuideMode, hasFirstFrame: boolean): GuideModeState {
  const missingFirstFrame = mode === VideoClipGuideMode.FIRST_FRAME && !hasFirstFrame
  return {
    label: missingFirstFrame ? MISSING_FIRST_FRAME_LABEL : CLIP_GUIDE_MODE_META[mode].label,
    missingFirstFrame,
  }
}

export function guideModeIssue(
  mode: VideoClipGuideMode,
  hasFirstFrame: boolean,
): string | undefined {
  return guideModeState(mode, hasFirstFrame).missingFirstFrame
    ? MISSING_FIRST_FRAME_ISSUE
    : undefined
}

export interface ClipRenderInput {
  regenerateClipIds: string[]
  spec: ClipSpec
  modes: ClipModes
  /** 镜头素材是否生成 HappyWan 原生声音 */
  audio: boolean
}

/** 渲染请求中与镜头生成有关的字段；视频始终由镜头生成合成，规格、方式与声音设置都随请求发送 */
export function buildClipRenderFields(
  input: ClipRenderInput,
): Pick<
  RenderVideoRequest,
  | 'regenerateClipIds'
  | 'clipResolution'
  | 'clipModel'
  | 'clipSplitMode'
  | 'clipGuideMode'
  | 'clipAudio'
> {
  return {
    regenerateClipIds: input.regenerateClipIds,
    clipResolution: input.spec.resolution,
    clipModel: input.spec.model,
    clipSplitMode: input.modes.splitMode,
    clipGuideMode: input.modes.guideMode,
    clipAudio: input.audio,
  }
}

export function clipAudioLabel(audio: boolean): string {
  return audio ? '有声' : '静音'
}

export function captionsLabel(captionsEnabled: boolean): string {
  return captionsEnabled ? '有字幕' : '无字幕'
}

export const SILENT_UNCAPTIONED_WARNING = '成片将既无声音也无字幕，所有信息只能靠画面传达。'

/** 声音与字幕都关闭时需要提醒：成片只剩画面 */
export function isSilentAndUncaptioned(audio: boolean, captionsEnabled: boolean): boolean {
  return !audio && !captionsEnabled
}

export function describeClipEngine(audio: boolean): { title: string; description: string } {
  return {
    title: 'HappyWan 图生视频 · ' + (audio ? '含原生声音' : '静音'),
    description:
      (audio ? '生成与画面匹配的环境音和动作声音。' : '生成静音素材。') +
      '首帧图只作用于第一段。新素材、勾选重做或更改规格及参考图的镜头按服务商规则计费。',
  }
}
