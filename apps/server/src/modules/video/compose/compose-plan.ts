/**
 * @file 镜头合成计划
 * @description 纯函数：把镜头素材路径、脚本分段、画幅、声音开关与字幕烧录开关转换为 ffmpeg 参数数组与字幕文本文件清单。画面统一缩放留边到 VIDEO_ASPECT_DIMENSIONS 的固定尺寸（与画幅一一对应、不依赖探测素材），逐镜头时每段用末帧补齐后按帧裁到镜头时长再拼接，整段素材裁到总时长；开启声音时取有声素材的音轨（静音素材用等长静音补齐）与画面一起拼接，关闭时输出整段静音 AAC 音轨；开启字幕烧录时逐段用 drawtext 烧录在下方安全区，关闭时不生成任何字幕滤镜与文本文件（也不需要字体），不加水印。不执行任何命令。
 */
import {
  VIDEO_ASPECT_DIMENSIONS,
  type VideoAspectRatio,
  type VideoShot,
  type VideoEdit,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { FFMPEG_FPS, wrapCaption } from '../media/ffmpeg-plan'
import { VideoRenderError } from '../media/video-render.error'

const AUDIO_RATE = 44100
const SILENCE = `anullsrc=r=${AUDIO_RATE}:cl=stereo`
const AUDIO_FORMAT = `aresample=${AUDIO_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`
/** 字幕中心所在高度占画面的比例：避开平台底部的标题、进度条与评论区 */
const CAPTION_CENTER_Y = 0.76

export interface ComposePlanClip {
  path: string
  shotIndex: number
  /** 只有素材确实带音轨时为 true；为 false 时用静音补齐，不读取 [i:a] */
  hasAudio: boolean
}

export interface ComposePlanInput {
  clips: ComposePlanClip[]
  shots: readonly VideoShot[]
  captions?: VideoEdit['captions']
  durationSec: number
  aspectRatio: VideoAspectRatio
  audio: boolean
  /** false 时不生成任何字幕滤镜与文本文件 */
  burnCaptions: boolean
  outputPath: string
  /** 烧录字幕且有非空字幕时必须提供 */
  fontFile?: string
}

export interface ComposeTextFile {
  /** 相对 ffmpeg 工作目录的文件名 */
  name: string
  content: string
}

export interface ComposePlan {
  args: string[]
  textFiles: ComposeTextFile[]
  width: number
  height: number
}

interface Segment {
  input: number
  frames: number
  hasAudio: boolean
}

/** 滤镜参数值中的 ':' 和 '\' 需要转义并加引号，Windows 字体路径才能被滤镜图解析 */
function filterPath(filePath: string): string {
  return `'${filePath.replaceAll('\\', '/').replaceAll(':', '\\:')}'`
}

function seconds(frames: number): string {
  return String(Math.round((frames / FFMPEG_FPS) * 1000) / 1000)
}

export function composeDimensions(aspectRatio: VideoAspectRatio): {
  width: number
  height: number
} {
  const dims = VIDEO_ASPECT_DIMENSIONS[aspectRatio] as
    (typeof VIDEO_ASPECT_DIMENSIONS)[VideoAspectRatio] | undefined
  if (!dims) throw new VideoRenderError(`不支持的画幅：${aspectRatio}`)
  return dims
}

/** 烧录字幕且有非空字幕时才需要字体 */
export function needsCaptionFont(
  shots: readonly Pick<VideoShot, 'caption'>[],
  burnCaptions: boolean,
): boolean {
  return burnCaptions && shots.some(shot => shot.caption.trim())
}

function planSegments(input: ComposePlanInput): Segment[] {
  const { clips, shots, durationSec } = input
  if (!clips.length) throw new VideoRenderError('没有可合成的镜头素材')
  const whole = clips[0]
  if (clips.length === 1 && whole?.shotIndex === WHOLE_VIDEO_SHOT_INDEX) {
    return [{ input: 0, frames: Math.round(durationSec * FFMPEG_FPS), hasAudio: whole.hasAudio }]
  }
  if (clips.length !== shots.length) throw new VideoRenderError('镜头素材数量与脚本不符')
  return clips.map((clip, index) => {
    const shot = shots[index]
    if (!shot || clip.shotIndex !== index) throw new VideoRenderError('镜头素材顺序不符')
    const frames = Math.round(shot.endSec * FFMPEG_FPS) - Math.round(shot.startSec * FFMPEG_FPS)
    if (frames <= 0) throw new VideoRenderError('镜头时长无效')
    return { input: index, frames, hasAudio: clip.hasAudio }
  })
}

function captionFilters(
  input: ComposePlanInput,
  W: number,
  H: number,
): {
  filters: string[]
  textFiles: ComposeTextFile[]
} {
  const textFiles: ComposeTextFile[] = []
  if (!input.burnCaptions) return { filters: [], textFiles }
  const size = Math.round(Math.min(W, H) * 0.055)
  const cues = input.captions ?? input.shots
  const filters = cues.flatMap((shot, index) => {
    const caption = shot.caption.trim()
    if (!caption) return []
    if (!input.fontFile) throw new VideoRenderError('烧录字幕需要字体文件')
    // 字幕通过文件传给 drawtext，用户文本不需要做滤镜图转义
    const name = `caption-${index}.txt`
    textFiles.push({ name, content: wrapCaption(caption, (W * 0.86) / size) })
    // 最后一段用闭区间到总时长，避免末帧因浮点误差没有字幕
    const last = index === cues.length - 1 && (!input.captions || shot.endSec === input.durationSec)
    const end = last ? input.durationSec : shot.endSec
    const enable = `gte(t\\,${shot.startSec})*${last ? 'lte' : 'lt'}(t\\,${end})`
    return [
      `drawtext=fontfile=${filterPath(input.fontFile)}:expansion=none:textfile=${name}:` +
        `fontsize=${size}:fontcolor=white:line_spacing=8:borderw=2:bordercolor=black@0.6:` +
        `box=1:boxcolor=black@0.45:boxborderw=14:x=(w-text_w)/2:` +
        `y=h*${CAPTION_CENTER_Y}-text_h/2:enable='${enable}'`,
    ]
  })
  return { filters, textFiles }
}

export function buildComposePlan(input: ComposePlanInput): ComposePlan {
  const { width: W, height: H } = composeDimensions(input.aspectRatio)
  const segments = planSegments(input)
  const args = ['-hide_banner', '-loglevel', 'error', '-y']
  for (const clip of input.clips) args.push('-i', clip.path)

  const graph: string[] = []
  segments.forEach((segment, index) => {
    const length = seconds(segment.frames)
    // 素材按整秒生成，可能比镜头略长或略短：先缩放留边统一画面，再用末帧补齐、按帧数裁切
    graph.push(
      `[${segment.input}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,` +
        `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${FFMPEG_FPS},` +
        `tpad=stop_mode=clone:stop_duration=${length},trim=end_frame=${segment.frames},` +
        `setpts=PTS-STARTPTS[v${index}]`,
    )
    if (!input.audio) return
    const source = segment.hasAudio ? `[${segment.input}:a]${AUDIO_FORMAT},apad` : SILENCE
    graph.push(`${source},atrim=duration=${length},asetpts=PTS-STARTPTS[a${index}]`)
  })
  const pads = segments
    .map((_, index) => (input.audio ? `[v${index}][a${index}]` : `[v${index}]`))
    .join('')
  graph.push(
    input.audio
      ? `${pads}concat=n=${segments.length}:v=1:a=1[vc][a]`
      : `${pads}concat=n=${segments.length}:v=1:a=0[vc]`,
  )
  // 关闭声音时仍输出静音音轨，部分平台拒收没有音轨的视频
  if (!input.audio) graph.push(`${SILENCE},atrim=duration=${input.durationSec}[a]`)
  const { filters, textFiles } = captionFilters(input, W, H)
  graph.push(`[vc]${[...filters, 'format=yuv420p'].join(',')}[v]`)

  args.push(
    '-filter_complex',
    graph.join(';'),
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-r',
    String(FFMPEG_FPS),
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    String(AUDIO_RATE),
    '-ac',
    '2',
    '-t',
    String(input.durationSec),
    '-movflags',
    '+faststart',
    input.outputPath,
  )
  return { args, textFiles, width: W, height: H }
}
