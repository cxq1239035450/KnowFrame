/**
 * @file 镜头合成器真实冒烟测试
 * @description 使用本地 lavfi 素材验证逐镜、合并与整段实片的尺寸、时长、原声与字幕时间码，以及素材库配乐的循环与缺失回退。仅在 RUN_CLIP_RENDER_SMOKE=1 时运行，不提交外部任务。
 */
import { Readable } from 'stream'
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { z } from 'zod'
import { WHOLE_VIDEO_SHOT_INDEX } from '@knowframe/shared'
import type { ClipComposeInput, ComposeClip } from '../compose/clip-composer'
import { FfmpegClipComposer } from '../compose/ffmpeg-clip-composer'
import { extractTailFrame } from '../media/tail-frame'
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

smokeIt(
  '从真实片段裁切时间点前提取 PNG 末帧',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'clip-tail-test-'))
    try {
      const video = await makeClip(dir, 'source.mp4', 'blue', false)
      const image = await extractTailFrame(video, 1360, 'ffmpeg')
      expect(image.subarray(1, 4).toString()).toBe('PNG')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  30000,
)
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

async function audioPeak(dir: string, name: string, atSec?: number): Promise<number> {
  const range = atSec === undefined ? [] : ['-ss', String(atSec), '-t', '0.2']
  const result = await runProcess(
    'ffmpeg',
    [
      '-hide_banner',
      ...range,
      '-i',
      join(dir, `${name}.mp4`),
      '-af',
      'volumedetect',
      '-f',
      'null',
      '-',
    ],
    { label: '冒烟音量', cwd: dir, timeoutMs: 30_000 },
  )
  const match = /max_volume:\s*(-?[\d.]+|-inf) dB/.exec(result.outputTail)
  return !match || match[1] === '-inf' ? -Infinity : Number(match[1])
}

async function captionFrames(dir: string, name: string, frames: number[]): Promise<Buffer> {
  const file = join(dir, name + '.gray')
  const select = frames.map(frame => `eq(n\\,${frame})`).join('+')
  await runProcess(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      name + '.mp4',
      '-vf',
      `select=${select},crop=480:128:120:908`,
      '-fps_mode',
      'passthrough',
      '-an',
      '-pix_fmt',
      'gray',
      '-f',
      'rawvideo',
      '-y',
      file,
    ],
    { label: '字幕区域抽帧', cwd: dir, timeoutMs: 30000 },
  )
  return readFile(file)
}

function expectStreams(info: Probe, width: number, height: number, durationSec: number): void {
  const video = info.streams.find(stream => stream.codec_type === 'video')
  expect(video).toMatchObject({ width, height })
  expect(info.streams.some(stream => stream.codec_type === 'audio')).toBe(true)
  expect(Math.abs(info.format.duration - durationSec)).toBeLessThan(0.15)
}

describe('真实镜头合成（FfmpegClipComposer）', () => {
  smokeIt(
    '关闭原声后仍可本地包装，标题不延长原片，旁白不挤占下一句',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'kf-finish-'))
      try {
        const video = await makeClip(dir, 'plain.mp4', 'blue', false)
        const synthesizeCues = jest
          .fn()
          .mockResolvedValueOnce([Buffer.alloc(22050)])
          .mockResolvedValueOnce([Buffer.alloc(120000)])
        const composer = new FfmpegClipComposer({
          ffmpegPath: 'ffmpeg',
          ffprobePath: 'ffprobe',
          tts: { synthesize: jest.fn(), synthesizeCues },
        })
        const input = {
          title: '标题%{n} / 演示',
          jobKey: 'finish',
          clips: [{ shotIndex: 0, hasAudio: false, video }],
          shots: [{ startSec: 0, endSec: 2, caption: '测试', visual: 'v' }],
          durationSec: 2,
          aspectRatio: '16:9' as const,
          audio: false,
          burnCaptions: false,
          finish: { titleCard: true, music: true, narration: true },
        }
        const result = await composer.compose(input)
        expectStreams(await probe(dir, 'finish', result.video), 1280, 720, 2)
        expect(await audioPeak(dir, 'finish')).toBeGreaterThan(-50)
        await expect(composer.compose(input)).rejects.toThrow('第 1 条字幕')
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    },
    30000,
  )
  smokeIt(
    '素材库配乐循环铺满全片、可随原声压低，文件缺失时改用自动生成的配乐',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'kf-library-music-'))
      try {
        const video = await makeClip(dir, 'plain', 'green', false)
        await runProcess(
          'ffmpeg',
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-f',
            'lavfi',
            '-i',
            'sine=frequency=220:sample_rate=44100',
            '-t',
            '0.8',
            '-c:a',
            'pcm_s16le',
            '-y',
            'track.wav',
          ],
          { label: '冒烟配乐', cwd: dir, timeoutMs: 30_000 },
        )
        const track = await readFile(join(dir, 'track.wav'))
        const composer = new FfmpegClipComposer({ ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe' })
        const input: ClipComposeInput = {
          jobKey: 'library-music',
          clips: [{ shotIndex: 0, hasAudio: false, video }],
          shots: [{ startSec: 0, endSec: 2, caption: '', visual: 'v' }],
          durationSec: 2,
          aspectRatio: '16:9',
          audio: false,
          burnCaptions: false,
          finish: { titleCard: false, music: true, narration: false },
          musicTrack: { assetId: 'a', extension: 'wav', open: async () => Readable.from(track) },
        }
        const library = await composer.compose(input)
        expectStreams(await probe(dir, 'library', library.video), 1280, 720, 2)
        // 配乐只有 0.8 秒，1.5 秒处仍有声音说明循环生效
        expect(await audioPeak(dir, 'library', 1.5)).toBeGreaterThan(-40)

        const fallback = await composer.compose({
          ...input,
          musicTrack: { ...input.musicTrack!, open: async () => null },
        })
        expectStreams(await probe(dir, 'fallback', fallback.video), 1280, 720, 2)
        expect(await audioPeak(dir, 'fallback')).toBeGreaterThan(-50)

        const sine = await makeClip(dir, 'sine', 'red', true)
        const ducked = await composer.compose({
          ...input,
          audio: true,
          clips: [{ shotIndex: 0, hasAudio: true, video: sine }],
        })
        expectStreams(await probe(dir, 'ducked', ducked.video), 1280, 720, 2)
        expect(await audioPeak(dir, 'ducked', 1)).toBeGreaterThan(-30)
      } finally {
        await rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
      }
    },
    60_000,
  )
  smokeIt(
    '120 秒、24 个素材流，跨 100 秒批次边界的字幕和音轨连续',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'kf-long-'))
      try {
        const source = await makeClip(dir, 'blue', 'blue', true)
        const shots = Array.from({ length: 24 }, (_, i) => ({
          startSec: i * 5,
          endSec: i * 5 + 5,
          caption: '',
          visual: 'v',
        }))
        const composer = new FfmpegClipComposer({ ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe' })
        const info = await composer.composeFile(
          {
            shots,
            clips: shots.map((_, shotIndex) => ({
              shotIndex,
              video: async () => Readable.from(source),
              hasAudio: true,
            })),
            durationSec: 120,
            aspectRatio: '16:9',
            audio: true,
            burnCaptions: true,
            captions: [{ startSec: 99, endSec: 101, caption: '跨批字幕' }],
            jobKey: 'long-test',
          },
          async file => probe(dir, 'result', await readFile(file.filePath)),
        )
        expectStreams(info, 1280, 720, 120)
        expect(await audioPeak(dir, 'result', 100.5)).toBeGreaterThan(-30)
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    },
    120000,
  )
  smokeIt(
    '逐镜与分组合成裁切声画并保留或静音原声，整段素材铺满全片',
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

        const grouped = await composer.compose({
          ...input,
          shots: [
            { ...input.shots[0]!, endSec: 0.6 },
            { ...input.shots[0]!, startSec: 0.6, caption: '组内第二镜头' },
            { ...input.shots[1]!, startNewGroup: true },
          ],
          clips: [
            { ...clips[0]!, shotEndIndex: 1 },
            { ...clips[1]!, shotIndex: 2 },
          ],
        })
        expectStreams(await probe(dir, 'grouped', grouped.video), 720, 1280, 3)
        expect(await audioPeak(dir, 'grouped', 0.9)).toBeGreaterThan(-30)
        expect(await audioPeak(dir, 'grouped', 1.5)).toBeLessThan(-80)

        const silent = await composer.compose({
          ...input,
          audio: false,
          captions: [{ startSec: 0.4, endSec: 2.1, caption: '跨镜头字幕' }],
        })
        expectStreams(await probe(dir, 'silent', silent.video), 720, 1280, 3)
        // volumedetect 对数字静音报告 -91 dB 左右
        expect(await audioPeak(dir, 'silent')).toBeLessThan(-80)

        const reference = await composer.compose({ ...input, audio: false, burnCaptions: false })
        await writeFile(join(dir, 'reference.mp4'), reference.video)
        // 30 fps，取字幕起点、切镜点和字幕终点两侧相邻的帧。
        const frames = [11, 12, 13, 38, 39, 62, 63]
        const baseline = await captionFrames(dir, 'reference', frames)
        const rendered = await captionFrames(dir, 'silent', frames)
        const area = 480 * 128
        expect(baseline.length).toBe(area * frames.length)
        expect(rendered.length).toBe(baseline.length)
        const failures: string[] = []
        frames.forEach((frame, index) => {
          const offset = index * area
          const pixels = rendered.subarray(offset, offset + area)
          // 只统计明显变亮的字形像素，排除压缩噪声与字幕暗底。
          const brightened = pixels.reduce(
            (n, y, i) => n + Number(y - baseline[offset + i]! > 80),
            0,
          )
          const visible = frame >= 12 && frame < 63
          if (visible ? brightened < 100 : brightened > 8) {
            failures.push(
              `字幕质检 ${(frame / 30).toFixed(3)}s（帧 ${frame}）：预期${visible ? '有' : '无'}字幕，亮化像素 ${brightened}`,
            )
          }
        })

        expect(failures).toEqual([])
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
