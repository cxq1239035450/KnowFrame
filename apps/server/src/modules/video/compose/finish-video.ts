/**
 * @file 成片包装与混音
 * @description 仅在合并所有批次后叠加任务标题、配乐和字幕旁白。标题按文件传递，音频限峰，片头不增加时长。
 */
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TtsPort } from '@integrations/tts/tts.port'
import { wrapCaption } from '../media/ffmpeg-plan'
import type { ClipComposeInput } from './clip-composer'
import { filterPath, type ComposePlan } from './compose-plan'
import { TRACK_RATE, writeMusic, writeSpeech } from './local-soundtrack'

export async function finishVideo(
  input: ClipComposeInput,
  dir: string,
  plan: ComposePlan,
  font: string | undefined,
  tts: TtsPort | undefined,
  run: (args: string[], seconds: number) => Promise<void>,
): Promise<string> {
  const finish = input.finish
  const source = join(dir, 'output.mp4')
  if (!finish?.music && !finish?.narration && !finish?.titleCard) return source
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', 'output.mp4']
  const filters: string[] = []
  const duration = input.durationSec
  const audio: string[] = []
  function track(name: string, volume: number): void {
    args.push('-f', 's16le', '-ar', String(TRACK_RATE), '-ac', '1', '-i', name)
    const index = audio.length + 1
    filters.push(
      '[' +
        index +
        ':a]atrim=duration=' +
        duration +
        ',aresample=44100,pan=stereo|c0=c0|c1=c0,volume=' +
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
  if (finish.music) {
    await writeMusic(join(dir, 'score.pcm'))
    args.push('-stream_loop', '-1')
    track('score.pcm', finish.narration ? 0.38 : 0.75)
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
    filters.push('[0:a]volume=' + (finish.narration ? 0.19 : 0.55) + '[fx]')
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
  args.push(
    '-filter_complex',
    filters.join(';'),
    '-map',
    finish.titleCard ? '[v]' : '0:v:0',
    '-map',
    audio.length ? '[mix]' : '0:a:0',
  )
  if (finish.titleCard)
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p')
  else args.push('-c:v', 'copy')
  if (audio.length) args.push('-c:a', 'aac', '-b:a', '192k')
  else args.push('-c:a', 'copy')
  args.push('-t', String(duration), '-movflags', '+faststart', result)
  await run(args, duration)
  return result
}
