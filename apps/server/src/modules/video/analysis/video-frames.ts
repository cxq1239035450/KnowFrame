/**
 * @file 视频分析抽帧计划
 * @description 纯函数：ffprobe 读取视频时长与尺寸的参数及其输出校验、按时长均匀规划关键帧时间点、单帧抽取（长边不超过 FRAME_MAX_EDGE 的 JPEG）的 ffmpeg 参数，以及时间码格式化。参数以数组给出，由 process.util 直接执行，不经过 shell。
 */
import { z } from 'zod'

/** 关键帧长边上限：足够看清字幕与构图，又不让多张图片撑大 Agent 上下文 */
export const FRAME_MAX_EDGE = 768

export interface VideoProbe {
  /** 容器没有记录时长（如部分 WebM）时为 null */
  durationSec: number | null
  width: number | null
  height: number | null
}

export class VideoProbeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VideoProbeError'
  }
}

const numeric = z.union([z.number(), z.string()]).optional()

const FfprobeOutputSchema = z.object({
  streams: z.array(z.looseObject({ width: numeric, height: numeric })).default([]),
  format: z.looseObject({ duration: numeric }).optional(),
})

const positive = (value: number | string | undefined): number | null => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

const positiveInt = (value: number | string | undefined): number | null => {
  const parsed = positive(value)
  return parsed === null ? null : Math.round(parsed)
}

export function buildProbeArgs(inputFile: string): string[] {
  return [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height:format=duration',
    '-of',
    'json',
    inputFile,
  ]
}

export function parseProbeOutput(stdout: string): VideoProbe {
  let raw: unknown
  try {
    raw = JSON.parse(stdout)
  } catch {
    throw new VideoProbeError('ffprobe 输出不是有效 JSON')
  }
  const parsed = FfprobeOutputSchema.safeParse(raw)
  if (!parsed.success) throw new VideoProbeError('ffprobe 输出格式无法识别')
  const [stream] = parsed.data.streams
  if (!stream) throw new VideoProbeError('视频中没有画面轨道')
  return {
    durationSec: positive(parsed.data.format?.duration),
    width: positiveInt(stream.width),
    height: positiveInt(stream.height),
  }
}

/** 第 i 帧取在 (i + 0.5) / n 处，避开片头黑场与片尾；时长未知时只取第一帧 */
export function planFrameTimestamps(durationSec: number | null, count: number): number[] {
  if (!durationSec || count < 1) return [0]
  return Array.from(
    { length: count },
    (_, index) => Math.round(((durationSec * (index + 0.5)) / count) * 1000) / 1000,
  )
}

export const frameFileName = (index: number): string =>
  `frame-${String(index + 1).padStart(2, '0')}.jpg`

export function buildFrameArgs(input: {
  inputFile: string
  timeSec: number
  outputFile: string
}): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    // -ss 放在 -i 之前按关键帧快速定位，长视频也只解码少量数据
    '-ss',
    input.timeSec.toFixed(3),
    '-i',
    input.inputFile,
    '-frames:v',
    '1',
    '-vf',
    `scale='min(${FRAME_MAX_EDGE},iw)':'min(${FRAME_MAX_EDGE},ih)':force_original_aspect_ratio=decrease`,
    '-q:v',
    '3',
    input.outputFile,
  ]
}

/** m:ss，或带一位小数的 m:ss.s */
export function formatClock(seconds: number, options: { tenths?: boolean } = {}): string {
  const safe = Math.max(0, seconds)
  if (options.tenths) {
    const tenths = Math.round(safe * 10)
    const minutes = Math.floor(tenths / 600)
    const rest = (tenths % 600) / 10
    return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`
  }
  const whole = Math.round(safe)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
