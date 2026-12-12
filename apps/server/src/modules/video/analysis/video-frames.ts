/**
 * @file 视频分析抽帧计划
 * @description 纯函数：ffprobe 读取视频时长与尺寸的参数及其输出校验、ffmpeg 镜头切换检测的参数及其输出解析、按镜头规划关键帧（每个镜头取开头与结尾两帧以便判断运镜，短镜头取中间一帧；超过上限时每个镜头一帧并均匀挑选镜头；不足下限时按时长均匀补帧）、按时长均匀规划关键帧时间点、单帧抽取（长边不超过 FRAME_MAX_EDGE 的 JPEG）的 ffmpeg 参数，以及时间码格式化。参数以数组给出，由 process.util 直接执行，不经过 shell。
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

/** 镜头切换检测时先缩小画面：scene 分数对分辨率不敏感，缩小后解码与比较都快得多 */
const SCENE_DETECT_WIDTH = 320
/** 短于此时长的镜头并入前一个镜头，避免闪白、字幕弹出等被当成切镜 */
export const MIN_SHOT_SEC = 0.3
/** 短于此时长的镜头只取中间一帧 */
export const TWO_FRAME_MIN_SHOT_SEC = 1.2
/** 补帧时与已有关键帧的最小间隔 */
const MIN_FRAME_GAP_SEC = 0.25
/** 镜头开头 / 结尾帧离切点的距离上限，避开转场的过渡画面 */
const SHOT_EDGE_OFFSET_SEC = 0.3

export interface ShotSpan {
  startSec: number
  endSec: number
}

/** 关键帧在所属镜头中的位置 */
export type FrameRole = 'start' | 'middle' | 'end'

export interface PlannedFrame {
  timeSec: number
  /** 所属镜头在 shots 中的下标；时长未知、没有镜头划分时为 null */
  shot: number | null
  role: FrameRole
}

export interface FramePlan {
  shots: ShotSpan[]
  frames: PlannedFrame[]
}

const round3 = (value: number): number => Math.round(value * 1000) / 1000

export function buildSceneDetectArgs(input: {
  inputFile: string
  threshold: number
  outputFile: string
}): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    input.inputFile,
    '-an',
    '-vf',
    `scale=${SCENE_DETECT_WIDTH}:-2,select='gt(scene,${input.threshold})',metadata=print:file=${input.outputFile}`,
    '-f',
    'null',
    '-',
  ]
}

/** metadata=print 的输出中每个被选中的帧一行 pts_time，即镜头切换的时间点 */
export function parseSceneCuts(output: string): number[] {
  const cuts = [...output.matchAll(/pts_time:(\d+(?:\.\d+)?)/g)]
    .map(match => Number(match[1]))
    .filter(value => Number.isFinite(value) && value > 0)
  return [...new Set(cuts.map(round3))].sort((a, b) => a - b)
}

/** 按切点把 [0, 时长] 划分为镜头；离片头片尾或上一个切点太近的切点忽略 */
export function planShots(durationSec: number, cuts: readonly number[]): ShotSpan[] {
  const bounds = [0]
  for (const cut of [...cuts].sort((a, b) => a - b)) {
    const last = bounds[bounds.length - 1] ?? 0
    if (cut - last >= MIN_SHOT_SEC && durationSec - cut >= MIN_SHOT_SEC) bounds.push(round3(cut))
  }
  bounds.push(round3(durationSec))
  return bounds.slice(1).map((endSec, index) => ({ startSec: bounds[index] ?? 0, endSec }))
}

function shotFrames(shot: ShotSpan, index: number, single: boolean): PlannedFrame[] {
  const length = shot.endSec - shot.startSec
  if (single || length < TWO_FRAME_MIN_SHOT_SEC) {
    return [{ timeSec: round3(shot.startSec + length / 2), shot: index, role: 'middle' }]
  }
  const offset = Math.min(SHOT_EDGE_OFFSET_SEC, length * 0.15)
  return [
    { timeSec: round3(shot.startSec + offset), shot: index, role: 'start' },
    { timeSec: round3(shot.endSec - offset), shot: index, role: 'end' },
  ]
}

/** 均匀挑选 count 个下标 */
function pickEvenly(total: number, count: number): number[] {
  if (count >= total) return Array.from({ length: total }, (_, index) => index)
  return Array.from({ length: count }, (_, index) => Math.floor(((index + 0.5) * total) / count))
}

const shotIndexAt = (shots: readonly ShotSpan[], timeSec: number): number => {
  const index = shots.findIndex(shot => timeSec >= shot.startSec && timeSec < shot.endSec)
  return index === -1 ? shots.length - 1 : index
}

export function planSceneFrames(
  durationSec: number | null,
  cuts: readonly number[],
  options: { minFrames: number; maxFrames: number },
): FramePlan {
  const maxFrames = Math.max(1, options.maxFrames)
  const minFrames = Math.min(Math.max(1, options.minFrames), maxFrames)
  if (!durationSec) return { shots: [], frames: [{ timeSec: 0, shot: null, role: 'middle' }] }

  const shots = planShots(durationSec, cuts)
  const twoFrameTotal = shots.reduce(
    (sum, shot) => sum + (shot.endSec - shot.startSec >= TWO_FRAME_MIN_SHOT_SEC ? 2 : 1),
    0,
  )
  const frames =
    twoFrameTotal <= maxFrames
      ? shots.flatMap((shot, index) => shotFrames(shot, index, false))
      : pickEvenly(shots.length, maxFrames).flatMap(index => {
          const shot = shots[index]
          return shot ? shotFrames(shot, index, true) : []
        })

  // 镜头很少（如一镜到底）时按时长均匀补帧，优先补在离已有关键帧最远的位置
  const candidates = planFrameTimestamps(durationSec, minFrames)
  while (frames.length < minFrames) {
    const scored = candidates
      .map(timeSec => ({
        timeSec,
        gap: Math.min(...frames.map(frame => Math.abs(frame.timeSec - timeSec))),
      }))
      .filter(item => item.gap >= MIN_FRAME_GAP_SEC)
      .sort((a, b) => b.gap - a.gap)
    const best = scored[0]
    if (!best) break
    frames.push({ timeSec: best.timeSec, shot: shotIndexAt(shots, best.timeSec), role: 'middle' })
  }
  return { shots, frames: frames.sort((a, b) => a.timeSec - b.timeSec) }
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
