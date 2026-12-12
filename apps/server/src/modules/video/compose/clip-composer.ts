/**
 * @file 镜头合成器接口
 * @description 视频模块内部的镜头合成契约与注入 token：把 video-gen 生成并持久化的镜头素材按脚本时间轴拼接、按开关烧录字幕，并按开关保留素材原生声音或输出静音音轨，返回 mp4 字节供调用方写入存储。实现（ffmpeg、mock）由 ClipComposeModule 按 VIDEO_GEN_PROVIDER 选择；不生成画面、不调用外部服务。
 */
import type { VideoEdit, VideoAspectRatio, VideoShot } from '@knowframe/shared'
import type { EngineInfo } from '@integrations/integration.types'

export const CLIP_COMPOSER = Symbol('CLIP_COMPOSER')

export interface ComposeClip {
  clipId?: string
  /** 镜头序号；整段生成的素材为 WHOLE_VIDEO_SHOT_INDEX */
  shotIndex: number
  video: Buffer
  /** 生成快照是否要求了原生声音（request.audio === true）；为 false 时绝不读取该素材的音轨 */
  hasAudio: boolean
}

export interface ClipComposeInput {
  /** 逐镜头时与 shots 一一对应且按序；整段生成时只有一段并铺满全片 */
  clips: ComposeClip[]
  /** 首尾相接覆盖 [0, durationSec] 的分段，burnCaptions 开启时 caption 烧录为字幕 */
  shots: VideoShot[]
  captions?: VideoEdit['captions']
  durationSec: number
  aspectRatio: VideoAspectRatio
  /** true 时保留素材原生声音（没有声音的素材用等长静音补齐），false 时输出整段静音音轨 */
  audio: boolean
  /** false 时不烧录字幕，也不需要字体 */
  burnCaptions: boolean
  /** 幂等键，同时用作临时目录名的一部分 */
  jobKey: string
  title?: string
}

export interface ClipComposeResult {
  video: Buffer
  contentType: 'video/mp4'
  width: number
  height: number
  engine: string
  /** 合成耗时 */
  durationMs: number
}

export interface ClipComposer {
  readonly engine: EngineInfo
  compose(input: ClipComposeInput): Promise<ClipComposeResult>
}
