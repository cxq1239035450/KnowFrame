/**
 * @file 成片包装与混音
 * @description 仅在合并所有批次后叠加任务标题、配乐和字幕旁白。配乐可以是本地生成的循环配乐，或调用方已写入工作目录的素材库背景音乐（循环铺满全片）；开启旁白时按字幕时间窗压低配乐，只保留素材原声时用原声压低配乐。标题按文件传递，音频限峰，片头不增加时长，过长的滤镜图改为脚本文件传入。
 */
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TtsPort } from '@integrations/tts/tts.port'
import { wrapCaption } from '../media/ffmpeg-plan'
import type { ClipComposeInput } from './clip-composer'
import { filterPath, type ComposePlan } from './compose-plan'
import { TRACK_RATE, writeMusic, writeSpeech } from './local-soundtrack'
import { duckingVolumeExpr, SIDECHAIN_DUCKING, speechWindows } from './music-ducking'

const AUDIO_RATE = 44100
const STEREO = `aresample=${AUDIO_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`
/** 没有旁白时配乐的固定音量 */
const MUSIC_SOLO_LEVEL = 0.75
/** 曲库音乐经过母带处理，响度远高于本地合成的配乐，先统一压低再套用同一套音量 */
const LIBRARY_MUSIC_GAIN = 0.5
const MAX_INLINE_FILTER = 16000

export interface FinishAudioOptions {
  /** 已写入工作目录的素材库配乐文件名；缺省时使用本地生成的循环配乐 */
  musicFile?: string
  /** 拼接后的原声里确有素材声音（保留原声且至少一段素材有音轨） */
  clipAudio?: boolean
}

export async function finishVideo(
  input: ClipComposeInput,
  dir: string,
  plan: ComposePlan,
  font: string | undefined,
  tts: TtsPort | undefined,
  run: (args: string[], seconds: number) => Promise<void>,
  options: FinishAudioOptions = {},
): Promise<string> {
  const finish = input.finish
  const source = join(dir, 'output.mp4')
  if (!finish?.music && !finish?.narration && !finish?.titleCard) return source
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', 'output.mp4']
  const filters: string[] = []
  const duration = input.durationSec
  const audio: string[] = []
  let inputs = 1
  function track(name: string, volume: number): void {
    args.push('-f', 's16le', '-ar', String(TRACK_RATE), '-ac', '1', '-i', name)
    const index = inputs++
    filters.push(
      '[' +
        index +
        ':a]atrim=duration=' +
        duration +
        ',aresample=' +
        AUDIO_RATE +
        ',pan=stereo|c0=c0|c1=c0,volume=' +
        volume +
        '[t' +
        index +
        ']',
    )
    audio.push('[t' + index + ']')
  }
  if (finish.narration) {
    const voicePath = join(dir, 'voice.pcm')
    if (!existsSync(voicePath)) {
      await writeSpeech(voicePath, input, tts)
    }
    track('voice.pcm', 1)
  }
  // 只保留原声（无旁白）时用原声做侧链压低配乐；有旁白时按字幕时间窗压低
  const sidechain = !!finish.music && !finish.narration && !!options.clipAudio
  if (finish.music) {
    const index = inputs++
    let chain: string
    if (options.musicFile) {
      args.push('-stream_loop', '-1', '-i', options.musicFile)
      chain = `[${index}:a]atrim=duration=${duration},${STEREO},volume=${LIBRARY_MUSIC_GAIN}`
    } else {
      await writeMusic(join(dir, 'score.pcm'))
      args.push('-stream_loop', '-1', '-f', 's16le', '-ar', String(TRACK_RATE), '-ac', '1')
      args.push('-i', 'score.pcm')
      chain = `[${index}:a]atrim=duration=${duration},aresample=${AUDIO_RATE},pan=stereo|c0=c0|c1=c0`
    }
    const level = finish.narration
      ? `volume='${duckingVolumeExpr(speechWindows(input.captions ?? input.shots, duration))}':eval=frame`
      : `volume=${MUSIC_SOLO_LEVEL}`
    if (sidechain) {
      filters.push(`${chain},${level}[m${index}]`)
      filters.push(`[m${index}][sc]${SIDECHAIN_DUCKING}[t${index}]`)
    } else filters.push(`${chain},${level}[t${index}]`)
    audio.push('[t' + index + ']')
  }
  if (finish.titleCard && font) {
    const size = Math.round(Math.min(plan.width, plan.height) * 0.07)
    const lines = wrapCaption(input.title?.trim() || '视频', (0.82 * plan.width) / size).split('\n')
    const title =
      lines.length > 2
        ? lines[0] + '\n' + Array.from(lines[1]!).slice(0, -1).join('') + '…'
        : lines.join('\n')
    await writeFile(join(dir, 'title.txt'), title, 'utf8')
    const until = Math.min(4, duration / 2)
    const alpha =
      'min(1,min(t/' +
      Math.min(0.3, until / 3) +
      ',(' +
      until +
      '-t)/' +
      Math.min(0.5, until / 3) +
      '))'
    filters.push(
      '[0:v]drawtext=fontfile=' +
        filterPath(font) +
        ':textfile=title.txt:expansion=none:fontsize=' +
        size +
        ":fontcolor=white:line_spacing=10:box=1:boxcolor=0x071421@0.78:boxborderw=22:x=(w-text_w)/2:y=(h-text_h)/2:alpha='" +
        alpha +
        "':enable='lt(t," +
        until +
        ")'[v]",
    )
  }
  if (audio.length) {
    const clipVolume = 'volume=' + (finish.narration ? 0.19 : 0.55)
    if (sidechain) {
      filters.unshift(`[0:a]${STEREO},asplit=2[fxsrc][sc]`)
      filters.push(`[fxsrc]${clipVolume}[fx]`)
    } else filters.push(`[0:a]${clipVolume}[fx]`)
    filters.push(
      '[fx]' +
        audio.join('') +
        'amix=inputs=' +
        (1 + audio.length) +
        ':duration=first:normalize=0,alimiter=limit=0.84:level=false:latency=1,afade=t=out:st=' +
        Math.max(0, duration - 1) +
        ':d=1[mix]',
    )
  }
  const result = join(dir, 'finished.mp4')
  const graph = filters.join(';')
  if (graph.length > MAX_INLINE_FILTER) {
    await writeFile(join(dir, 'finish-filters.txt'), graph, 'utf8')
    args.push('-filter_complex_script', 'finish-filters.txt')
  } else args.push('-filter_complex', graph)
  args.push('-map', finish.titleCard ? '[v]' : '0:v:0', '-map', audio.length ? '[mix]' : '0:a:0')
  if (finish.titleCard)
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p')
  else args.push('-c:v', 'copy')
  if (audio.length) args.push('-c:a', 'aac', '-b:a', '192k')
  else args.push('-c:a', 'copy')
  args.push('-t', String(duration), '-movflags', '+faststart', result)
  await run(args, duration)
  return result
}
