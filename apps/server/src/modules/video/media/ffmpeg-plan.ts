/**
 * @file ffmpeg 渲染计划
 * @description 纯函数：把脚本分段、画幅、标题和画面来源（逐镜头或整段的生成片段、逐镜头的画面图片、参考图片或渐变背景）转换为 ffmpeg 参数数组与字幕文本文件清单，并提供字幕折行与中文字体查找；不执行任何命令，由 FfmpegVideoRenderer 负责落盘与调用。
 */
import { existsSync } from 'fs'
import {
  VIDEO_ASPECT_DIMENSIONS,
  type VideoAspectRatio,
  type VideoShot,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { VideoRenderError } from './video-render.error'

export const FFMPEG_FPS = 30
export const FFMPEG_WATERMARK = 'KnowFrame · ffmpeg'

export const CAPTION_FONT_CANDIDATES: readonly string[] = [
  'C:/Windows/Fonts/msyh.ttc',
  'C:/Windows/Fonts/simhei.ttf',
  '/System/Library/Fonts/PingFang.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc',
]

/** 配置了 VIDEO_FONT_FILE 时必须存在；未配置时依次查找常见系统中文字体 */
export function findCaptionFont(
  configured: string | undefined,
  fileExists: (filePath: string) => boolean = existsSync,
): string {
  if (configured) {
    if (!fileExists(configured)) throw new VideoRenderError(`VIDEO_FONT_FILE 不存在：${configured}`)
    return configured
  }
  const found = CAPTION_FONT_CANDIDATES.find(candidate => fileExists(candidate))
  if (!found) throw new VideoRenderError('找不到可显示中文的字体，请设置 VIDEO_FONT_FILE')
  return found
}

/** 滤镜参数值中的 ':' 和 '\' 需要转义，整个值还要加引号，滤镜图解析器才能正确识别 Windows 路径 */
function filterPath(filePath: string): string {
  return `'${filePath.replaceAll('\\', '/').replaceAll(':', '\\:')}'`
}

const CJK_CHAR_RE =
  /[\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/
const SPACE_RE = /\s/
// eslint-disable-next-line no-control-regex -- Latin-1 范围（含控制字符）都按半角宽度计算
const HALF_WIDTH_RE = /[\u0000-\u00ff]/
const ELLIPSIS = '…'
const MAX_CAPTION_LINES = 3
const UNIT_EPS = 1e-9

type CaptionToken = { type: 'word' | 'space' | 'cjk'; text: string }

function charUnits(char: string): number {
  return HALF_WIDTH_RE.test(char) ? 0.55 : 1
}

function textUnits(str: string): number {
  let total = 0
  for (const char of str) total += charUnits(char)
  return total
}

function tokenizeParagraph(paragraph: string): CaptionToken[] {
  const tokens: CaptionToken[] = []
  let word = ''
  const flushWord = (): void => {
    if (word) {
      tokens.push({ type: 'word', text: word })
      word = ''
    }
  }
  for (const char of paragraph) {
    if (SPACE_RE.test(char)) {
      flushWord()
      if (tokens.length > 0 && tokens[tokens.length - 1]?.type !== 'space') {
        tokens.push({ type: 'space', text: ' ' })
      }
    } else if (CJK_CHAR_RE.test(char)) {
      flushWord()
      tokens.push({ type: 'cjk', text: char })
    } else {
      word += char
    }
  }
  flushWord()
  if (tokens[tokens.length - 1]?.type === 'space') tokens.pop()
  return tokens
}

/**
 * drawtext 不会自动换行，所以按每行的近似字宽预算预先折行：中日韩文字逐字换行，拉丁单词整体换行，
 * 超长单词按字符硬切；超过 3 行时截断并在末行加省略号。
 */
export function wrapCaption(text: string, maxUnits: number): string {
  const lines: string[] = []
  const spaceWidth = charUnits(' ')
  for (const paragraph of text.split('\n')) {
    let line = ''
    let units = 0
    let pendingSpace = false

    const pushLine = (): void => {
      if (line) {
        lines.push(line)
        line = ''
        units = 0
      }
      pendingSpace = false
    }

    for (const token of tokenizeParagraph(paragraph)) {
      if (token.type === 'space') {
        if (line) pendingSpace = true
        continue
      }

      const tokenWidth = textUnits(token.text)
      const sep = pendingSpace ? ' ' : ''
      const sepWidth = pendingSpace ? spaceWidth : 0

      if (line && units + sepWidth + tokenWidth <= maxUnits + UNIT_EPS) {
        line += sep + token.text
        units += sepWidth + tokenWidth
        pendingSpace = false
        continue
      }

      if (line) pushLine()

      if (tokenWidth <= maxUnits + UNIT_EPS || token.type === 'cjk') {
        line = token.text
        units = tokenWidth
        pendingSpace = false
        continue
      }

      for (const char of token.text) {
        const width = charUnits(char)
        if (line && units + width > maxUnits + UNIT_EPS) pushLine()
        line += char
        units += width
      }
      pendingSpace = false
    }
    pushLine()
  }

  if (lines.length <= MAX_CAPTION_LINES) return lines.join('\n')

  const kept = lines.slice(0, MAX_CAPTION_LINES)
  const lastLine = kept[MAX_CAPTION_LINES - 1] ?? ''
  const ellipsisWidth = charUnits(ELLIPSIS)
  const chars = Array.from(lastLine)
  let lastUnits = textUnits(lastLine)
  while (chars.length > 0 && lastUnits + ellipsisWidth > maxUnits + UNIT_EPS) {
    lastUnits -= charUnits(chars.pop() ?? '')
  }
  while (chars.length > 0 && SPACE_RE.test(chars[chars.length - 1] ?? '')) chars.pop()
  kept[MAX_CAPTION_LINES - 1] = chars.join('') + ELLIPSIS
  return kept.join('\n')
}

export interface FfmpegRenderPlanInput {
  /** 参考图片路径；没有时使用 lavfi 动态渐变背景 */
  imagePath?: string
  /** 逐镜头片段（与镜头一一对应），或一个 shotIndex 为 WHOLE_VIDEO_SHOT_INDEX 的整段片段 */
  clipPaths?: { path: string; shotIndex: number }[]
  /** 每个镜头各自的画面图片，按镜头顺序；优先于 imagePath */
  shotImagePaths?: string[]
  shots: readonly VideoShot[]
  durationSec: number
  aspectRatio: VideoAspectRatio
  title?: string
  outputPath: string
  fontFile: string
  watermark?: string
}

export interface FfmpegTextFile {
  /** 相对 ffmpeg 工作目录的文件名 */
  name: string
  content: string
}

export interface FfmpegRenderPlan {
  args: string[]
  /** 需要在 ffmpeg 工作目录中预先写出的文字文件 */
  textFiles: FfmpegTextFile[]
  width: number
  height: number
}

export function buildFfmpegRenderPlan(input: FfmpegRenderPlanInput): FfmpegRenderPlan {
  const { imagePath, shots, durationSec, aspectRatio, title, outputPath, fontFile } = input
  const dims = VIDEO_ASPECT_DIMENSIONS[aspectRatio] as
    (typeof VIDEO_ASPECT_DIMENSIONS)[VideoAspectRatio] | undefined
  if (!dims) throw new VideoRenderError(`不支持的画幅：${aspectRatio}`)
  const { width: W, height: H } = dims
  const base = Math.min(W, H)
  const frames = Math.round(durationSec * FFMPEG_FPS)
  const captionSize = Math.round(base * 0.055)
  const titleSize = Math.round(base * 0.06)
  const markSize = Math.round(base * 0.028)
  // expansion=none 让用户字幕中的 '%' 按字面显示，而不是被当作 drawtext 的 %{...} 展开语法
  const font = `fontfile=${filterPath(fontFile)}:expansion=none`
  // 文字通过文件传给 drawtext，用户文本永远不需要做滤镜图转义
  const textFiles: FfmpegTextFile[] = []
  const addText = (content: string): string => {
    const name = `text-${textFiles.length}.txt`
    textFiles.push({ name, content })
    return name
  }

  const args = ['-hide_banner', '-loglevel', 'error', '-y']
  let background: string
  const wholeClip =
    input.clipPaths?.length === 1 && input.clipPaths[0]?.shotIndex === WHOLE_VIDEO_SHOT_INDEX
      ? input.clipPaths[0]
      : undefined
  if (wholeClip) {
    args.push('-i', wholeClip.path)
    // 整段素材按整秒生成，可能比脚本略长或略短：短的用末帧补齐，长的裁到总帧数
    background =
      `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,` +
      `fps=${FFMPEG_FPS},tpad=stop_mode=clone:stop_duration=2,trim=end_frame=${frames},` +
      'setpts=PTS-STARTPTS'
  } else if (input.clipPaths?.length) {
    if (input.clipPaths.length !== shots.length)
      throw new VideoRenderError('镜头素材数量与脚本不符')
    const parts = input.clipPaths.map((clip, index) => {
      const shot = shots[index]
      if (!shot || clip.shotIndex !== index) throw new VideoRenderError('镜头素材顺序不符')
      args.push('-i', clip.path)
      const length = Math.round(shot.endSec * FFMPEG_FPS) - Math.round(shot.startSec * FFMPEG_FPS)
      return (
        '[' +
        index +
        ':v]scale=' +
        W +
        ':' +
        H +
        ':force_original_aspect_ratio=increase,crop=' +
        W +
        ':' +
        H +
        ',setsar=1,fps=' +
        FFMPEG_FPS +
        ',tpad=stop_mode=clone:stop_duration=2,trim=end_frame=' +
        length +
        ',setpts=PTS-STARTPTS[c' +
        index +
        ']'
      )
    })
    background =
      parts.join(';') +
      ';' +
      input.clipPaths.map((_, index) => '[c' + index + ']').join('') +
      'concat=n=' +
      input.clipPaths.length +
      ':v=1:a=0'
  } else if (input.shotImagePaths?.length) {
    if (input.shotImagePaths.length !== shots.length)
      throw new VideoRenderError('镜头图片数量与脚本不符')
    const parts = input.shotImagePaths.map((path, index) => {
      const shot = shots[index] as VideoShot
      const length = Math.max(
        1,
        Math.round(shot.endSec * FFMPEG_FPS) - Math.round(shot.startSec * FFMPEG_FPS),
      )
      args.push(
        '-loop',
        '1',
        '-framerate',
        String(FFMPEG_FPS),
        '-t',
        String(length / FFMPEG_FPS + 1),
        '-i',
        path,
      )
      // 每个镜头单独从 zoom=1 开始缓推，镜头之间硬切
      return (
        `[${index}:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=decrease,` +
        `pad=${W * 2}:${H * 2}:(ow-iw)/2:(oh-ih)/2:color=white,` +
        `zoompan=z='1+0.08*on/${length}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${FFMPEG_FPS},` +
        `setsar=1,trim=end_frame=${length},setpts=PTS-STARTPTS[s${index}]`
      )
    })
    background =
      parts.join(';') +
      ';' +
      input.shotImagePaths.map((_, index) => `[s${index}]`).join('') +
      `concat=n=${input.shotImagePaths.length}:v=1:a=0`
  } else if (imagePath) {
    args.push(
      '-loop',
      '1',
      '-framerate',
      String(FFMPEG_FPS),
      '-t',
      String(durationSec),
      '-i',
      imagePath,
    )
    // 先放大 2 倍再 zoompan，可以避免原尺寸 zoompan 的像素抖动；zoom 从 1 开始，保证第 0 帧就是上传的图片（按目标画幅裁切）
    background =
      `[0:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},` +
      `zoompan=z='1+0.12*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${FFMPEG_FPS},setsar=1`
  } else {
    args.push(
      '-f',
      'lavfi',
      '-t',
      String(durationSec),
      '-i',
      `gradients=s=${W}x${H}:r=${FFMPEG_FPS}:c0=0x1e3a8a:c1=0x7c3aed:c2=0xdb2777:nb_colors=3:speed=0.015`,
    )
    background = '[0:v]setsar=1'
  }
  args.push('-f', 'lavfi', '-t', String(durationSec), '-i', 'anullsrc=r=44100:cl=stereo')

  const filters = [background]
  // 上传的图片自带版式，标题叠加会遮挡它，所以只在生成的渐变背景上绘制标题
  if (title && !imagePath && !input.clipPaths?.length && !input.shotImagePaths?.length) {
    const titleFile = addText(wrapCaption(title, (W * 0.86) / titleSize))
    filters.push(
      `drawtext=${font}:textfile=${titleFile}:fontsize=${titleSize}:fontcolor=white:` +
        `line_spacing=6:box=1:boxcolor=black@0.45:boxborderw=12:x=(w-text_w)/2:y=h*0.08`,
    )
  }
  shots.forEach((shot, index) => {
    if (!shot.caption) return
    // 最后一段用闭区间到总时长，避免末帧因浮点误差没有字幕
    const last = index === shots.length - 1
    const enable = `gte(t\\,${shot.startSec})*${last ? 'lte' : 'lt'}(t\\,${last ? durationSec : shot.endSec})`
    const captionFile = addText(wrapCaption(shot.caption, (W * 0.86) / captionSize))
    filters.push(
      `drawtext=${font}:textfile=${captionFile}:fontsize=${captionSize}:` +
        `fontcolor=white:line_spacing=8:box=1:boxcolor=black@0.55:boxborderw=14:x=(w-text_w)/2:y=h*0.80-text_h/2:enable='${enable}'`,
    )
  })
  const markFile = addText(input.watermark ?? FFMPEG_WATERMARK)
  const margin = Math.round(base * 0.04)
  filters.push(
    `drawtext=${font}:textfile=${markFile}:fontsize=${markSize}:fontcolor=white@0.75:` +
      `box=1:boxcolor=black@0.35:boxborderw=6:x=w-text_w-${margin}:y=h-text_h-${margin}`,
  )
  filters.push(`fade=t=out:st=${Math.max(0, durationSec - 0.5)}:d=0.5`, 'format=yuv420p')

  args.push(
    '-filter_complex',
    `${filters.join(',')}[v]`,
    '-map',
    '[v]',
    '-map',
    `${input.clipPaths?.length || input.shotImagePaths?.length || 1}:a`,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-r',
    String(FFMPEG_FPS),
    '-c:a',
    'aac',
    '-b:a',
    '64k',
    '-t',
    String(durationSec),
    '-movflags',
    '+faststart',
    outputPath,
  )
  return { args, textFiles, width: W, height: H }
}
