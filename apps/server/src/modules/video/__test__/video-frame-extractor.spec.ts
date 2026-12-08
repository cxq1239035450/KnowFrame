/**
 * @file 视频关键帧抽取器测试
 * @description 用假进程验证 ffprobe 与逐帧 ffmpeg 的调用参数、工作目录、关键帧读回与时间点、缺帧跳过、失败时清理临时目录；真实 ffmpeg 冒烟测试需设置 RUN_FFMPEG_SMOKE=1 才运行（生成 3 秒测试视频后抽帧）。
 */
import { mkdtemp, readdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { VideoFrameExtractor } from '../analysis/video-frame-extractor'
import { parseProbeOutput } from '../analysis/video-frames'
import { runProcess } from '../media/process.util'
import { sniffImage } from '../studio/media.util'
import { createFakeSpawn, type FakeSpawnCall } from './media-fake-spawn'
import { MP4_BYTES } from './video-studio.fakes'

const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const PROBE_STDOUT = JSON.stringify({
  streams: [{ width: 1280, height: 720 }],
  format: { duration: '10.0' },
})

describe('VideoFrameExtractor', () => {
  let scratchRoot: string

  beforeEach(async () => {
    scratchRoot = await mkdtemp(join(tmpdir(), 'knowframe-frames-test-'))
  })

  afterEach(async () => {
    await rm(scratchRoot, { recursive: true, force: true })
  })

  const writeFrame = async (call: FakeSpawnCall): Promise<void> => {
    const output = call.args.at(-1)
    if (typeof call.options.cwd !== 'string' || !output) throw new Error('missing cwd')
    await writeFile(join(call.options.cwd, output), JPEG_BYTES)
  }

  it('先 ffprobe 再逐帧抽取，返回各帧时间点并清理临时目录', async () => {
    const fake = createFakeSpawn(async call => {
      if (call.command === 'ffprobe-bin') return { exitCode: 0, stdout: PROBE_STDOUT }
      await writeFrame(call)
      return { exitCode: 0 }
    })
    const extractor = new VideoFrameExtractor(
      { ffmpegPath: 'ffmpeg-bin', ffprobePath: 'ffprobe-bin' },
      { spawnProcess: fake.spawnProcess, scratchRoot },
    )

    const result = await extractor.extract({
      jobKey: 'a1-run-1',
      video: MP4_BYTES,
      extension: 'mp4',
      frameCount: 4,
    })

    expect(result.probe).toEqual({ durationSec: 10, width: 1280, height: 720 })
    expect(result.frames.map(frame => frame.timeSec)).toEqual([1.25, 3.75, 6.25, 8.75])
    expect(result.frames[0]?.image).toEqual({ bytes: JPEG_BYTES, extension: 'jpg' })
    const [probe, ...frames] = fake.calls
    expect(probe?.args.at(-1)).toBe('source.mp4')
    expect(frames).toHaveLength(4)
    expect(frames[1]?.args).toEqual(expect.arrayContaining(['-ss', '3.750', '-i', 'source.mp4']))
    expect(frames[1]?.args.at(-1)).toBe('frame-02.jpg')
    expect(fake.calls.every(call => call.options.shell === false)).toBe(true)
    expect(await readdir(scratchRoot)).toEqual([])
  })

  it('ffmpeg 没有输出画面的帧直接跳过；一帧都没有时报错', async () => {
    const partial = createFakeSpawn(async (call, index) => {
      if (call.command === 'ffprobe-bin') return { exitCode: 0, stdout: PROBE_STDOUT }
      if (index !== 3) await writeFrame(call)
      return { exitCode: 0 }
    })
    const extractor = new VideoFrameExtractor(
      { ffmpegPath: 'ffmpeg-bin', ffprobePath: 'ffprobe-bin' },
      { spawnProcess: partial.spawnProcess, scratchRoot },
    )
    const result = await extractor.extract({
      jobKey: 'k',
      video: MP4_BYTES,
      extension: 'mp4',
      frameCount: 3,
    })
    expect(result.frames.map(frame => frame.timeSec)).toEqual([1.667, 8.333])

    const none = createFakeSpawn(async call =>
      call.command === 'ffprobe-bin' ? { exitCode: 0, stdout: PROBE_STDOUT } : { exitCode: 0 },
    )
    await expect(
      new VideoFrameExtractor(
        { ffmpegPath: 'ffmpeg-bin', ffprobePath: 'ffprobe-bin' },
        { spawnProcess: none.spawnProcess, scratchRoot },
      ).extract({ jobKey: 'k', video: MP4_BYTES, extension: 'mp4', frameCount: 2 }),
    ).rejects.toThrow('未能从视频中抽取到关键帧')
    expect(await readdir(scratchRoot)).toEqual([])
  })

  it('ffprobe 失败时抛出带输出尾部的错误并清理临时目录', async () => {
    const fake = createFakeSpawn(async () => ({ exitCode: 1, stderr: 'Invalid data found' }))
    const extractor = new VideoFrameExtractor(
      { ffmpegPath: 'ffmpeg-bin', ffprobePath: 'ffprobe-bin' },
      { spawnProcess: fake.spawnProcess, scratchRoot },
    )
    await expect(
      extractor.extract({ jobKey: 'k', video: MP4_BYTES, extension: 'mp4', frameCount: 2 }),
    ).rejects.toThrow('Invalid data found')
    expect(fake.calls).toHaveLength(1)
    expect(await readdir(scratchRoot)).toEqual([])
  })
})

const smokeIt = process.env.RUN_FFMPEG_SMOKE === '1' ? it : it.skip

describe('VideoFrameExtractor 真实冒烟', () => {
  smokeIt(
    '从 3 秒测试视频中抽出长边不超过 768 的 JPEG 关键帧',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'knowframe-frames-smoke-'))
      try {
        await runProcess(
          'ffmpeg',
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-f',
            'lavfi',
            '-i',
            'testsrc=size=1280x720:rate=25:duration=3',
            '-pix_fmt',
            'yuv420p',
            'clip.mp4',
          ],
          { label: 'ffmpeg 生成测试视频', cwd: dir, timeoutMs: 60_000 },
        )
        const extractor = new VideoFrameExtractor({ ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe' })
        const result = await extractor.extract({
          jobKey: 'smoke',
          video: await readFile(join(dir, 'clip.mp4')),
          extension: 'mp4',
          frameCount: 4,
        })
        expect(result.probe.width).toBe(1280)
        expect(result.probe.height).toBe(720)
        expect(result.probe.durationSec).toBeCloseTo(3, 1)
        expect(result.frames).toHaveLength(4)
        const first = result.frames[0]
        if (!first) throw new Error('no frame')
        expect(sniffImage(first.image.bytes)?.extension).toBe('jpg')

        await writeFile(join(dir, 'frame.jpg'), first.image.bytes)
        const { stdout } = await runProcess(
          'ffprobe',
          ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', 'frame.jpg'],
          { label: 'ffprobe 读取关键帧', cwd: dir, timeoutMs: 30_000 },
        )
        expect(parseProbeOutput(stdout)).toMatchObject({ width: 768, height: 432 })
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    },
    120_000,
  )
})
