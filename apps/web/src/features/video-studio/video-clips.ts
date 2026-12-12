/**
 * @file 镜头素材展示规则
 * @description 镜头规格、付费确认与素材状态展示，生成参数不携带剪辑选项。
 */
import {
  type RenderVideoRequest,
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipResolution,
  type VideoClipSplitMode,
  VideoClipStatus,
  type VideoClip,
  type VideoGeneration,
  type VideoStudioMeta,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'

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

export function canRegenerateClip(clip: VideoClip): boolean {
  return clip.status === VideoClipStatus.SUCCEEDED || clip.status === VideoClipStatus.FAILED
}

export function latestClips(clips: VideoClip[]): VideoClip[] {
  const latest = new Map<number, VideoClip>()
  for (const clip of [...clips].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (!latest.has(clip.shotIndex)) latest.set(clip.shotIndex, clip)
  }
  return [...latest.values()].sort((a, b) => a.shotIndex - b.shotIndex)
}

export function clipShotLabel(shotIndex: number): string {
  return shotIndex === WHOLE_VIDEO_SHOT_INDEX ? '整段' : String(shotIndex + 1)
}

export interface ClipModeMeta {
  label: string
  description: string
}

export const CLIP_SPLIT_MODE_META: Record<VideoClipSplitMode, ClipModeMeta> = {
  per_shot: {
    label: '逐镜头拆分生成',
    description: '每个镜头单独生成一段，再按时间轴拼接；每段画面更贴合各自的镜头描述。',
  },
  single: {
    label: '整段一次生成',
    description: '所有镜头写进一条提示词，一次生成整段视频；镜头之间衔接更自然。',
  },
}

export const CLIP_GUIDE_MODE_META: Record<VideoClipGuideMode, ClipModeMeta> = {
  reference: {
    label: '参考图优先',
    description:
      '设定图和参考图一起交给模型；有首帧图时作为图1，提示词要求开头与之一致，但不保证完全相同。',
  },
  first_frame: {
    label: '首帧优先',
    description: '首帧图严格作为第一段的开头画面，这一段不带参考图；之后各段仍使用设定图和参考图。',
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

/** 首帧图被删除后不能再用首帧优先（服务端会拒绝），退回参考图优先 */
export function effectiveGuideMode(
  mode: VideoClipGuideMode,
  hasFirstFrame: boolean,
): VideoClipGuideMode {
  return mode === VideoClipGuideMode.FIRST_FRAME && !hasFirstFrame
    ? VideoClipGuideMode.REFERENCE
    : mode
}

export interface ClipRenderInput {
  regenerateClipIds: string[]
  spec: ClipSpec
  modes: ClipModes
  /** 镜头素材是否生成 HappyWan 原生声音 */
  audio: boolean
  hasFirstFrame: boolean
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
    clipGuideMode: effectiveGuideMode(input.modes.guideMode, input.hasFirstFrame),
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

/** 提交镜头生成前的确认文案 */
export function describeClipRun(input: ClipRenderInput): string {
  const { spec, modes, regenerateClipIds, hasFirstFrame, audio } = input
  const guide = effectiveGuideMode(modes.guideMode, hasFirstFrame)
  return [
    `按 ${spec.resolution} · ${CLIP_MODEL_LABELS[spec.model]}，${CLIP_SPLIT_MODE_META[modes.splitMode].label}，第一段${CLIP_GUIDE_MODE_META[guide].label}，${audio ? '含原生声音' : '静音'}。`,
    `新素材、选中的 ${regenerateClipIds.length} 个重做素材，以及规格、生成方式、声音设置或参考图与已有素材不同的部分将调用付费服务；其余已有素材复用。`,
    '更改声音设置会按新设置生成新素材，与当前设置相同的已有素材继续复用，不会重复计费。',
    audio
      ? '以确认的设定图和上传的参考图作为画面参考，素材带有与画面匹配的环境音和动作声音。'
      : '以确认的设定图和上传的参考图作为画面参考，素材不带声音。',
  ].join('')
}
