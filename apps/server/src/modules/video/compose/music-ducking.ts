/**
 * @file 配乐闪避
 * @description 纯函数：按旁白字幕的时间窗生成配乐音量包络（ffmpeg volume 滤镜按帧求值的表达式），有人声时把配乐压低、句间恢复，并给出保留原声时用原声压低配乐的 sidechaincompress 参数。只生成表达式与滤镜参数，不执行命令。
 */
import { hasSpeakableText } from './local-soundtrack'

/** 句间配乐音量 */
export const MUSIC_LEVEL = 0.7
/** 旁白期间的配乐音量 */
export const MUSIC_DUCKED_LEVEL = 0.22
/** 压低与恢复各用的时长（秒） */
export const DUCK_RAMP_SEC = 0.15
/** 间隔短于它的两句合并为一个闪避窗口，避免配乐在短停顿里忽高忽低；必须大于两倍渐变时长，窗口的渐变才不会叠加 */
export const DUCK_MERGE_GAP_SEC = 0.4
/** 窗口数上限：长片字幕很多时继续合并间隔最短的窗口，控制表达式长度 */
export const DUCK_MAX_WINDOWS = 80

/** 原声闪避：素材原声出现时把配乐压低约 10 dB，原声停下后 0.4 秒内恢复 */
export const SIDECHAIN_DUCKING =
  'sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400:makeup=1'

export interface SpeechCue {
  startSec: number
  endSec: number
  caption: string
}

export interface DuckWindow {
  startSec: number
  endSec: number
}

const round = (value: number): number => Math.round(value * 1000) / 1000

/** 只有可朗读的字幕才会配音；窗口裁到 [0, durationSec] 并按时间合并 */
export function speechWindows(
  cues: readonly SpeechCue[],
  durationSec: number,
  maxWindows = DUCK_MAX_WINDOWS,
): DuckWindow[] {
  const sorted = cues
    .filter(cue => hasSpeakableText(cue.caption))
    .map(cue => ({
      startSec: Math.max(0, cue.startSec),
      endSec: Math.min(durationSec, cue.endSec),
    }))
    .filter(window => window.endSec > window.startSec)
    .sort((a, b) => a.startSec - b.startSec)
  const merged: DuckWindow[] = []
  for (const window of sorted) {
    const last = merged.at(-1)
    if (last && window.startSec - last.endSec < DUCK_MERGE_GAP_SEC)
      last.endSec = Math.max(last.endSec, window.endSec)
    else merged.push({ ...window })
  }
  while (merged.length > Math.max(1, maxWindows)) {
    let shortest = 0
    for (let i = 1; i < merged.length - 1; i++) {
      const gap = merged[i + 1]!.startSec - merged[i]!.endSec
      if (gap < merged[shortest + 1]!.startSec - merged[shortest]!.endSec) shortest = i
    }
    const [left, right] = [merged[shortest]!, merged[shortest + 1]!]
    merged.splice(shortest, 2, { startSec: left.startSec, endSec: right.endSec })
  }
  return merged.map(window => ({ startSec: round(window.startSec), endSec: round(window.endSec) }))
}

function offset(value: number): string {
  const rounded = round(value)
  return rounded >= 0 ? `t-${rounded}` : `t+${-rounded}`
}

/**
 * 句间为 MUSIC_LEVEL，旁白期间为 MUSIC_DUCKED_LEVEL，在句首前与句尾后各用 DUCK_RAMP_SEC 线性过渡。
 * 合并后窗口间隔不小于两倍渐变时长，各窗口的梯形可以直接相加。
 */
export function duckingVolumeExpr(windows: readonly DuckWindow[]): string {
  if (!windows.length) return String(MUSIC_LEVEL)
  const ramp = DUCK_RAMP_SEC
  const terms = windows.map(
    ({ startSec, endSec }) =>
      `clip((${offset(startSec - ramp)})/${ramp},0,1)*clip((${round(endSec + ramp)}-t)/${ramp},0,1)`,
  )
  return `${MUSIC_LEVEL}-${round(MUSIC_LEVEL - MUSIC_DUCKED_LEVEL)}*(${terms.join('+')})`
}
