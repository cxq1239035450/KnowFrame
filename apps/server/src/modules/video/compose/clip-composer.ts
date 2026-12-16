/**
 * @file 镜头合成器接口
 * @description 按素材覆盖的分镜范围拼接画面和原声，按独立时间轴烧录字幕，按包装选项混入配乐与旁白。ClipComposeModule 注入 FFmpeg 实现，合成器不发起生成请求，也不读取素材库：素材库配乐由调用方解析后以读取函数交来。
 */
import type { Readable } from 'stream'
import type {
  OutputLanguage,
  VideoEdit,
  VideoAspectRatio,
  VideoClipSegment,
  VideoShot,
} from '@knowframe/shared'
import type { EngineInfo } from '@integrations/integration.types'

export const CLIP_COMPOSER = Symbol('CLIP_COMPOSER')

export interface ComposeClip extends Pick<VideoClipSegment, 'shotIndex' | 'shotEndIndex'> {
  clipId?: string
  video: Buffer | (() => Promise<Readable>)
  /** 生成快照是否要求了原生声音（request.audio === true）；为 false 时绝不读取该素材的音轨 */
  hasAudio: boolean
}

/** 素材库背景音乐：调用方已确认可用，合成器只按需读取文件 */
export interface ComposeMusicTrack {
  assetId: string
  /** 文件扩展名（不含点），ffmpeg 按它识别容器 */
  extension: string
  /** 文件已不存在时返回 null，合成器改用自动生成的配乐 */
  open: () => Promise<Readable | null>
}

export interface ClipComposeInput {
  /** 素材按顺序覆盖全部分镜，合并时每组只有一段，整段模式下仅有一条素材。 */
  clips: ComposeClip[]
  /** 首尾相接覆盖 [0, durationSec] 的分段，burnCaptions 开启时 caption 烧录为字幕 */
  shots: VideoShot[]
  captionPosition?: VideoEdit['captionPosition']
  captions?: VideoEdit['captions']
  durationSec: number
  aspectRatio: VideoAspectRatio
  /** true 时保留素材原生声音（没有声音的素材用等长静音补齐），false 时输出整段静音音轨 */
  audio: boolean
  /** false 时不烧录字幕，也不需要字体 */
  burnCaptions: boolean
  /** 幂等键，同时用作临时目录名的一部分 */
  jobKey: string
  finish?: VideoEdit['finish']
  /** finish.music 开启且选择了素材库背景音乐时提供；缺省时使用自动生成的循环配乐 */
  musicTrack?: ComposeMusicTrack
  title?: string
  /** 任务输出语言，供本地配音选择匹配语种 */
  language?: OutputLanguage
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

export type FileComposition = Omit<ClipComposeResult, 'video'> & { filePath: string }

export interface ClipComposer {
  readonly narrationAvailable?: boolean
  /** 在清理临时文件前完成流式上传和成片登记。 */
  composeFile?<T>(
    input: ClipComposeInput,
    consume: (file: FileComposition) => Promise<T>,
  ): Promise<T>
  readonly engine: EngineInfo
  compose(input: ClipComposeInput): Promise<ClipComposeResult>
}
