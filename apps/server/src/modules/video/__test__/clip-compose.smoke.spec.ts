/**
 * @file 镜头合成器真实冒烟测试
 * @description RUN_CLIP_RENDER_SMOKE=1 时用本地 lavfi 生成一段带正弦音轨、一段无音轨的素材，验证 FfmpegClipComposer 逐镜头合成：开启声音时保留原声（无声素材静音补齐）、关闭声音时输出静音音轨，成片都有视频与音频流、尺寸与时长正确；整段素材铺满全片。不提交付费任务。
 */
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { z } from 'zod'
import { WHOLE_VIDEO_SHOT_INDEX } from '@knowframe/shared'
import type { ClipComposeInput, ComposeClip } from '../compose/clip-composer'
import { FfmpegClipComposer } from '../compose/ffmpeg-clip-composer'
import { runProcess } from '../media/process.util'

const smokeIt = process.env.RUN_CLIP_RENDER_SMOKE === '1' ? it : it.skip
const ProbeSchema = z.object({
  streams: z.array(
    z.object({
      codec_type: z.string(),
      width: z.number().optional(),
      height: z.number().optional(),
    }),
  ),
  format: z.object({ duration: z.coerce.number() }),
})
type Probe = z.infer<typeof ProbeSchema>

async function makeClip(dir: string, name: string, color: string, sine: boolean): Promise<Buffer> {
  const file = join(dir, `${name}.mp4`)
  const audioInput = sine ? ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100'] : []
  const audioCodec = sine ? ['-c:a', 'aac', '-shortest'] : []
  await runProcess(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      `color=c=${color}:s=480x854:r=24`,
      ...audioInput,
      '-t',
      '2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      ...audioCodec,
      '-y',
      file,
    ],
    { label: '冒烟素材', cwd: dir, timeoutMs: 30_000 },
  )
  return readFile(file)
}

async function probe(dir: string, name: string, video: Buffer): Promise<Probe> {
  const file = join(dir, `${name}.mp4`)
  await writeFile(file, video)
  const result = await runProcess(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,width,height:format=duration',
      '-of',
      'json',
      file,
    ],
    { label: '冒烟校验', cwd: dir, timeoutMs: 30_000 },
  )
  return ProbeSchema.parse(JSON.parse(result.stdout) as unknown)
}

async function audioPeak(dir: string, name: string): Promise<number> {
  const result = await runProcess(
    'ffmpeg',
    ['-hide_banner', '-i', join(dir, `${name}.mp4`), '-af', 'volumedetect', '-f', 'null', '-'],
    { label: '冒烟音量', cwd: dir, timeoutMs: 30_000 },
  )
  const match = /max_volume:\s*(-?[\d.]+|-inf) dB/.exec(result.outputTail)
  return !match || match[1] === '-inf' ? -Infinity : Number(match[1])
}

function expectStreams(info: Probe, width: number, height: number, durationSec: number): void {
  const video = info.streams.find(stream => stream.codec_type === 'video')
  expect(video).toMatchObject({ width, height })
  expect(info.streams.some(stream => stream.codec_type === 'audio')).toBe(true)
  expect(Math.abs(info.format.duration - durationSec)).toBeLessThan(0.15)
}

describe('真实镜头合成（FfmpegClipComposer）', () => {
  smokeIt(
    '逐镜头合成：开启声音保留原声、关闭声音输出静音音轨；整段素材铺满全片',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'knowframe-compose-smoke-'))
      try {
        const clips: ComposeClip[] = [
          { shotIndex: 0, video: await makeClip(dir, 'sine', 'red', true), hasAudio: true },
          { shotIndex: 1, video: await makeClip(dir, 'mute', 'blue', false), hasAudio: false },
        ]
        const input: ClipComposeInput = {
          clips,
          shots: [
            { startSec: 0, endSec: 1.3, visual: 'red', caption: '第一镜头' },
            { startSec: 1.3, endSec: 3, visual: 'blue', caption: 'Second shot' },
          ],
          durationSec: 3,
          aspectRatio: '9:16',
          audio: true,
          burnCaptions: true,
          jobKey: 'compose-smoke',
        }
        const composer = new FfmpegClipComposer({ ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe' })

        const audible = await composer.compose(input)
        expect(audible).toMatchObject({ width: 720, height: 1280, contentType: 'video/mp4' })
        expectStreams(await probe(dir, 'audible', audible.video), 720, 1280, 3)
        expect(await audioPeak(dir, 'audible')).toBeGreaterThan(-30)

        const silent = await composer.compose({
          ...input,
          audio: false,
          captions: [{ startSec: 0.4, endSec: 2.1, caption: '跨镜头字幕' }],
        })
        expectStreams(await probe(dir, 'silent', silent.video), 720, 1280, 3)
        // volumedetect 对数字静音报告 -91 dB 左右
        expect(await audioPeak(dir, 'silent')).toBeLessThan(-80)

        const whole = await composer.compose({
          ...input,
          aspectRatio: '1:1',
          durationSec: 2.5,
          shots: [{ startSec: 0, endSec: 2.5, visual: 'red', caption: '整段' }],
          clips: [{ ...clips[0]!, shotIndex: WHOLE_VIDEO_SHOT_INDEX }],
        })
        expectStreams(await probe(dir, 'whole', whole.video), 720, 720, 2.5)
      } finally {
        await rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
      }
    },
    180_000,
  )
})
