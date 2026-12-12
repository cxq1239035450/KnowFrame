/**
 * @file 短视频渲染器接口
 * @description 视频模块内部的渲染器契约与注入 token：按脚本分段把一整段短视频渲染为 mp4 字节，由调用方写入存储。具体实现（mock、ffmpeg、remotion）由 VideoMediaModule 按 VIDEO_RENDERER 选择；FFmpeg、Remotion 等本地命令只在这些实现中调用。
 */
import type { VideoAspectRatio, VideoShot } from '@knowframe/shared'
import type { EngineInfo, ImageAsset } from '@integrations/integration.types'

export const VIDEO_RENDERER = Symbol('VIDEO_RENDERER')

/** 发布平台的观看习惯，供渲染器安排字幕、节奏与安全区 */
export interface RenderPlatformBrief {
  label: string
  officialSpec: string
  safeZone: string
  captions: string
  pacing: string
  hook: string
  cta: string
}

export interface RenderVideoAsset {
  shotIndex: number
  video: Buffer
}

export interface RenderClipInput {
  /** 已持久化并读回的生成片段：逐镜头时每个镜头一段，按镜头精确裁切后合成；整段生成时只有一段（shotIndex 为 WHOLE_VIDEO_SHOT_INDEX），铺满全片 */
  clips?: RenderVideoAsset[]
  /** 幂等键，同时用作渲染工作目录名；只含字母、数字、- 和 _ */
  jobKey: string
  title: string
  durationSec: number
  aspectRatio: VideoAspectRatio
  /** 首尾相接覆盖 [0, durationSec] 的分段 */
  shots: VideoShot[]
  videoPrompt: string
  negativePrompt?: string
  /** 参考图片，作为视频首帧 */
  image?: ImageAsset
  /** 没有生成片段时作为镜头画面的图片（首帧图、参考图或三视图设定图）；第 i 个镜头使用 shotImages[i % n] */
  shotImages?: ImageAsset[]
  platform?: RenderPlatformBrief
  language?: { id: string; label: string }
}

export interface RenderClipResult {
  video: Buffer
  contentType: 'video/mp4'
  width: number
  height: number
  engine: string
  /** 渲染耗时 */
  durationMs: number
}

export interface VideoRenderer {
  /** 当前使用的渲染引擎 */
  readonly engine: EngineInfo
  render(input: RenderClipInput): Promise<RenderClipResult>
}
