/**
 * @file 镜头合成计划
 * @description 根据素材覆盖的镜头范围构建 ffmpeg 参数。每个素材按整段时间裁切或补齐声画，拼接后按原分镜或独立字幕轨按半开帧区间烧录字幕。只生成参数和文本清单，不执行命令。
 */
import {
  VIDEO_ASPECT_DIMENSIONS,
  VideoCaptionPosition,
  type VideoAspectRatio,
  type VideoClipSegment,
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

export interface ComposePlanClip extends Pick<VideoClipSegment, 'shotIndex' | 'shotEndIndex'> {
  path: string
  /** 只有素材确实带音轨时为 true；为 false 时用静音补齐，不读取 [i:a] */
  hasAudio: boolean
}

export interface TitleCardSpec {
  title: string
  /** 全片总时长，用于计算片头淡出截点；省略时取当前批次 durationSec */
  totalDurationSec?: number
  /** 当前分批在全片中的起始秒数，默认 0 */
  offsetSec?: number
}

export interface ComposePlanInput {
  clips: ComposePlanClip[]
  shots: readonly VideoShot[]
  captionPosition?: VideoEdit['captionPosition']
  captions?: VideoEdit['captions']
  durationSec: number
  aspectRatio: VideoAspectRatio
  audio: boolean
  /** false 时不生成任何字幕滤镜与文本文件 */
  burnCaptions: boolean
  /** 提供时在同一轮视频编码中直接绘制片头标题，免去全片二次重编码 */
  titleCard?: TitleCardSpec
  outputPath: string
  /** 烧录字幕且有非空字幕（或启用片头标题）时必须提供 */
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
export function filterPath(filePath: string): string {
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
    if (whole.shotEndIndex !== undefined) throw new VideoRenderError('整段素材不能指定末镜')
    return [{ input: 0, frames: Math.round(durationSec * FFMPEG_FPS), hasAudio: whole.hasAudio }]
  }
  let next = 0
  const segments = clips.map((clip, index) => {
    const end = clip.shotEndIndex ?? clip.shotIndex
    const first = shots[clip.shotIndex]
    const last = shots[end]
    if (
      !first ||
      !last ||
      clip.shotIndex !== next ||
      (clip.shotEndIndex !== undefined && end <= next)
    )
      throw new VideoRenderError('镜头素材顺序或覆盖范围不符')
    next = end + 1
    // 以整组的绝对帧边界计算差值，避免每镜独立取整造成累积误差或打断组内原声。
    const frames = Math.round(last.endSec * FFMPEG_FPS) - Math.round(first.startSec * FFMPEG_FPS)
    if (frames <= 0) throw new VideoRenderError('镜头时长无效')
    return { input: index, frames, hasAudio: clip.hasAudio }
  })
  if (next !== shots.length) throw new VideoRenderError('镜头素材数量与脚本不符')
  return segments
}

/** 返回时间点处或之后的第一帧，使用帧时间复核乘法舍入。 */
export function captionBoundaryFrame(timeSec: number): number {
  const nearest = Math.round(timeSec * FFMPEG_FPS)
  return nearest / FFMPEG_FPS < timeSec ? nearest + 1 : nearest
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
  const placement = input.captionPosition
  const x = placement === VideoCaptionPosition.LEFT ? 'w*0.07' : '(w-text_w)/2'
  const y =
    placement === VideoCaptionPosition.TOP
      ? 'h*0.08'
      : placement === VideoCaptionPosition.BOTTOM || placement === VideoCaptionPosition.LEFT
        ? 'h*0.93-text_h'
        : 'h*' + CAPTION_CENTER_Y + '-text_h/2'
  const cues = input.captions ?? input.shots
  const filters = cues.flatMap((shot, index) => {
    const caption = shot.caption.trim()
    if (!caption) return []
    if (!input.fontFile) throw new VideoRenderError('烧录字幕需要字体文件')
    // 字幕通过文件传给 drawtext，用户文本不需要做滤镜图转义
    const name = `caption-${index}.txt`
    textFiles.push({ name, content: wrapCaption(caption, (W * 0.86) / size) })
    // concat 的时间基和浮点秒比较可能在边界失准，直接比较恒定帧率下的帧序号。
    const start = captionBoundaryFrame(shot.startSec)
    const end = captionBoundaryFrame(shot.endSec)
    const enable = `gte(n\\,${start})*lt(n\\,${end})`
    return [
      `drawtext=fontfile=${filterPath(input.fontFile)}:expansion=none:textfile=${name}:` +
        `fontsize=${size}:fontcolor=white:line_spacing=8:borderw=2:bordercolor=black@0.6:` +
        `box=1:boxcolor=black@0.45:boxborderw=14:x=${x}:` +
        `y=${y}:enable='${enable}'`,
    ]
  })
  return { filters, textFiles }
}

function titleCardOverlay(
  input: ComposePlanInput,
  W: number,
  H: number,
): { filters: string[]; textFiles: ComposeTextFile[] } {
  if (!input.titleCard || !input.fontFile) return { filters: [], textFiles: [] }
  const total = input.titleCard.totalDurationSec ?? input.durationSec
  const offset = input.titleCard.offsetSec ?? 0
  const until = Math.min(4, total / 2)
  if (until <= 0 || offset >= until) return { filters: [], textFiles: [] }
  const size = Math.round(Math.min(W, H) * 0.07)
  const lines = wrapCaption(input.titleCard.title.trim() || '视频', (0.82 * W) / size).split('\n')
  const title =
    lines.length > 2
      ? lines[0] + '\n' + Array.from(lines[1]!).slice(0, -1).join('') + '…'
      : lines.join('\n')
  const timeExpr = offset > 0 ? `(t+${offset})` : 't'
  const alpha =
    `min(1\\,min(${timeExpr}/` +
    Math.min(0.3, until / 3) +
    `\\,(${until}-${timeExpr})/` +
    Math.min(0.5, until / 3) +
    '))'
  return {
    textFiles: [{ name: 'title.txt', content: title }],
    filters: [
      `drawtext=fontfile=${filterPath(input.fontFile)}:textfile=title.txt:expansion=none:` +
        `fontsize=${size}:fontcolor=white:line_spacing=10:box=1:boxcolor=0x071421@0.78:` +
        `boxborderw=22:x=(w-text_w)/2:y=(h-text_h)/2:alpha='${alpha}':enable='lt(${timeExpr}\\,${until})'`,
    ],
  }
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
  const titleOverlay = titleCardOverlay(input, W, H)
  textFiles.push(...titleOverlay.textFiles)
  graph.push(`[vc]${[...filters, ...titleOverlay.filters, 'format=yuv420p'].join(',')}[v]`)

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
