/**
 * @file 本地剪辑音轨
 * @description 按绝对采样位置写入对白，跳过纯标点空句、裁去朗读首尾冗余静音并支持 1.25 倍以内的线性贴窗压缩，禁止挤占下一句。合成原创循环配乐，避免按片段重启节拍或加载外部音源。
 */
import { open, writeFile } from 'node:fs/promises'
import type { TtsPort } from '@integrations/tts/tts.port'
import { VideoRenderError } from '../media/video-render.error'
import type { ClipComposeInput } from './clip-composer'

export const TRACK_RATE = 22050
/** 允许在裁去首尾静音后做最高 1.25x 线性压缩贴合字幕时窗，超出则提示用户缩短文案 */
export const MAX_SPEECH_SPEEDUP = 1.25
const SILENCE_THRESHOLD = 180
const SILENCE_PAD_SAMPLES = Math.round(TRACK_RATE * 0.02)

const sample = (t: number): number => Math.round(t * TRACK_RATE)

export function hasSpeakableText(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text)
}

/** 裁去真实语音首尾静音；全零合成测试缓冲区原样保留，不改变长度判定 */
export function trimPcmSilence(pcm: Buffer, threshold = SILENCE_THRESHOLD): Buffer {
  const total = Math.floor(pcm.length / 2)
  if (total === 0) return pcm
  let first = -1
  let last = -1
  for (let i = 0; i < total; i++) {
    if (Math.abs(pcm.readInt16LE(i * 2)) > threshold) {
      first = i
      break
    }
  }
  if (first < 0) return pcm
  for (let i = total - 1; i >= first; i--) {
    if (Math.abs(pcm.readInt16LE(i * 2)) > threshold) {
      last = i
      break
    }
  }
  const start = Math.max(0, first - SILENCE_PAD_SAMPLES)
  const end = Math.min(total, last + 1 + SILENCE_PAD_SAMPLES)
  return start === 0 && end === total ? pcm : pcm.subarray(start * 2, end * 2)
}

/** 在不超过 maxSpeedup 倍速的前提下将 16 位单声道 PCM 线性重采样贴合目标样本上限 */
export function fitPcmToWindow(
  rawPcm: Buffer,
  maxSamples: number,
  maxSpeedup = MAX_SPEECH_SPEEDUP,
): Buffer | null {
  if (!rawPcm.length || rawPcm.length % 2 !== 0 || maxSamples <= 0) return null
  const trimmed = trimPcmSilence(rawPcm)
  const totalSamples = trimmed.length / 2
  if (totalSamples <= maxSamples) return trimmed
  if (totalSamples > Math.floor(maxSamples * maxSpeedup)) return null
  const out = Buffer.allocUnsafe(maxSamples * 2)
  const ratio = (totalSamples - 1) / Math.max(1, maxSamples - 1)
  for (let i = 0; i < maxSamples; i++) {
    const pos = i * ratio
    const idx = Math.min(totalSamples - 1, Math.floor(pos))
    const next = Math.min(totalSamples - 1, idx + 1)
    const frac = pos - idx
    const value = Math.round(
      trimmed.readInt16LE(idx * 2) * (1 - frac) + trimmed.readInt16LE(next * 2) * frac,
    )
    out.writeInt16LE(Math.max(-32768, Math.min(32767, value)), i * 2)
  }
  return out
}

export async function writeSpeech(
  path: string,
  input: ClipComposeInput,
  tts?: TtsPort,
): Promise<void> {
  if (!tts?.synthesizeCues) throw new VideoRenderError('请先配置 Windows 本地配音')
  const rawCues = (input.captions ?? input.shots).map((c, i) => ({ ...c, index: i + 1 }))
  if (!rawCues.some(c => c.caption.trim())) throw new VideoRenderError('旁白需要非空字幕轨')
  const cues = rawCues.filter(c => hasSpeakableText(c.caption))
  const file = await open(path, 'w')
  try {
    await file.truncate(sample(input.durationSec) * 2)
    if (!cues.length) return
    for (let i = 0; i < cues.length; i += 12) {
      const group = cues.slice(i, i + 12)
      const audio =
        input.language !== undefined
          ? await tts.synthesizeCues(
              group.map(c => ({ text: c.caption.trim(), durationSec: c.endSec - c.startSec })),
              input.language,
            )
          : await tts.synthesizeCues(
              group.map(c => ({ text: c.caption.trim(), durationSec: c.endSec - c.startSec })),
            )
      for (const [j, cue] of group.entries()) {
        const rawPcm = audio[j]
        const start = sample(cue.startSec)
        const end = sample(cue.endSec)
        const maxSamples = end - start
        const pcm = rawPcm ? fitPcmToWindow(rawPcm, maxSamples) : null
        if (!pcm || end > sample(input.durationSec))
          throw new VideoRenderError(
            '第 ' + cue.index + ' 条字幕无法在时窗内朗读，请缩短文案或延长字幕',
          )
        const offset =
          start + Math.max(0, Math.min(sample(0.12), Math.floor((maxSamples - pcm.length / 2) / 2)))
        const { bytesWritten } = await file.write(pcm, 0, pcm.length, offset * 2)
        if (bytesWritten !== pcm.length) throw new VideoRenderError('旁白音轨写入不完整')
      }
    }
  } finally {
    await file.close()
  }
}

/** 96 BPM，八小节和弦与分解音；首尾收音使循环接缝回到零电平。 */
export async function writeMusic(path: string): Promise<void> {
  const chords = [
    [50, 57, 64, 66],
    [45, 52, 59, 61],
    [47, 54, 61, 62],
    [43, 50, 57, 59],
    [50, 57, 62, 66],
    [45, 52, 61, 64],
    [47, 54, 57, 62],
    [43, 50, 59, 62],
  ]
  const rate = TRACK_RATE,
    bar = 2.5
  const pcm = Buffer.alloc(rate * 20 * 2)
  const tone = (key: number, t: number): number =>
    Math.sin(2 * Math.PI * 440 * 2 ** ((key - 69) / 12) * t)
  for (let n = 0; n < pcm.length / 2; n++) {
    const time = n / rate,
      t = time % bar,
      beat = t % 0.625
    const chord = chords[Math.floor(time / bar)]!
    const envelope = Math.min(1, t * 6, (bar - t) * 4)
    const pad = chord.reduce((sum, key) => sum + tone(key, t), 0) / 4
    const note = chord[[0, 2, 1, 3][Math.floor(t / 0.625)]!]! + 12
    const bell =
      tone(note, beat) * Math.exp(-6 * beat) * Math.min(1, beat * 60, (0.625 - beat) * 40)
    const pulse =
      tone(chord[0]! - 12, beat) * Math.exp(-5 * beat) * Math.min(1, beat * 85, (0.625 - beat) * 50)
    pcm.writeInt16LE(
      Math.round((pad * 0.42 + bell * 0.27 + pulse * 0.36) * envelope * 16000),
      n * 2,
    )
  }
  await writeFile(path, pcm)
}
