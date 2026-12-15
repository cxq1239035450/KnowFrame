/**
 * @file 镜头合成器测试
 * @description 验证 FfmpegClipComposer 只对快照声明有声的素材用 ffprobe 确认音轨（声明有声但没有音轨时降级为静音补齐，关闭声音时不探测），在独立临时目录写入素材与字幕后调用 ffmpeg、读回结果并清理目录，关闭字幕烧录时不查找字体也不写字幕文件；MockClipComposer 输出确定性占位字节；ClipComposeModule 统一使用 FFmpeg。使用假进程，不启动真实 ffmpeg。
 */
import { existsSync } from 'fs'
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import type { ClipComposeInput } from '../compose/clip-composer'
import { createClipComposer } from '../compose/clip-compose.module'
import { FfmpegClipComposer } from '../compose/ffmpeg-clip-composer'
import { MockClipComposer } from './clip-composer.fake'
import { createFakeSpawn, type FakeSpawnCall } from './media-fake-spawn'

const input: ClipComposeInput = {
  clips: [
    { shotIndex: 0, video: Buffer.from('clip-0'), hasAudio: true },
    { shotIndex: 1, video: Buffer.from('clip-1'), hasAudio: false },
  ],
  shots: [
    { startSec: 0, endSec: 1.5, visual: 'a', caption: '你好' },
    { startSec: 1.5, endSec: 3, visual: 'b', caption: '' },
  ],
  durationSec: 3,
  aspectRatio: '1:1',
  audio: true,
  burnCaptions: true,
  jobKey: 'gen-render-1',
}

const graphOf = (call: FakeSpawnCall | undefined): string =>
  call?.args[call.args.indexOf('-filter_complex') + 1] ?? ''

describe('FfmpegClipComposer', () => {
  let scratchRoot: string

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    scratchRoot = await mkdtemp(join(tmpdir(), 'knowframe-compose-test-'))
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    await rm(scratchRoot, { recursive: true, force: true })
  })

  it('启动回收过期中断目录，保留同任务仍活跃的重试与近期目录', async () => {
    const id = '12345678-1234-4123-8123-123456789abc'
    const active = `attempt-${process.pid}-retry-${id}`
    const deadPid = process.pid + 1
    const abandoned = `attempt-${deadPid}-retry-${id}`
    const recent = `attempt-${deadPid}-recent-${id}`
    for (const name of [active, abandoned, recent]) await mkdir(join(scratchRoot, name))
    for (const name of [active, abandoned]) await utimes(join(scratchRoot, name), 1, 1)
    const signal = jest.spyOn(process, 'kill').mockImplementation(pid => {
      if (pid === deadPid) throw Object.assign(new Error('exited'), { code: 'ESRCH' })
      return true
    })
    await new FfmpegClipComposer(
      { ffmpegPath: '', ffprobePath: '' },
      { scratchRoot },
    ).onModuleInit()
    expect(signal).toHaveBeenCalledWith(process.pid, 0)
    expect((await readdir(scratchRoot)).sort()).toEqual([active, recent].sort())
  })

  const composerWith = (
    probeStdout: string,
  ): { composer: FfmpegClipComposer; calls: FakeSpawnCall[] } => {
    const fake = createFakeSpawn(async call => {
      if (call.command === 'ffprobe') return { exitCode: 0, stdout: probeStdout }
      const output = call.args[call.args.length - 1] as string
      expect(existsSync(join(call.options.cwd as string, 'caption-0.txt'))).toBe(true)
      await writeFile(output, 'composed')
      return { exitCode: 0 }
    })
    const composer = new FfmpegClipComposer(
      { ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe', fontFile: 'font.ttf' },
      { spawnProcess: fake.spawnProcess, fileExists: () => true, scratchRoot },
    )
    return { composer, calls: fake.calls }
  }

  it('只探测声明有声的素材，确认有音轨后取原声合成，读回结果并清理临时目录', async () => {
    const { composer, calls } = composerWith('1\n')
    const result = await composer.compose(input)
    expect(result).toMatchObject({
      video: Buffer.from('composed'),
      contentType: 'video/mp4',
      width: 720,
      height: 720,
      engine: 'ffmpeg-compose',
    })
    expect(calls.map(call => call.command)).toEqual(['ffprobe', 'ffmpeg'])
    expect(calls[0]?.args.at(-1)).toMatch(/clip-0\.mp4$/)
    expect(graphOf(calls[1])).toContain('[0:a]')
    expect(graphOf(calls[1])).not.toContain('[1:a]')
    expect(await readdir(scratchRoot)).toEqual([])
  })

  it('声明有声但没有音轨时以静音补齐，不读取该素材音轨', async () => {
    const { composer, calls } = composerWith('')
    await composer.compose(input)
    expect(graphOf(calls[1])).not.toMatch(/\[\d+:a\]/)
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.objectContaining({ clipIndex: 0, jobKey: 'gen-render-1' }),
    )
  })

  it('关闭声音时不探测音轨，输出静音音轨', async () => {
    const { composer, calls } = composerWith('1\n')
    await composer.compose({ ...input, audio: false })
    expect(calls.map(call => call.command)).toEqual(['ffmpeg'])
    expect(graphOf(calls[0])).toContain('anullsrc=r=44100:cl=stereo,atrim=duration=3[a]')
  })

  it('关闭字幕烧录时不查找字体、不写字幕文件、不绘制字幕', async () => {
    const fileExists = jest.fn(() => false)
    const fake = createFakeSpawn(async call => {
      const output = call.args[call.args.length - 1] as string
      expect(existsSync(join(call.options.cwd as string, 'caption-0.txt'))).toBe(false)
      await writeFile(output, 'composed')
      return { exitCode: 0 }
    })
    const composer = new FfmpegClipComposer(
      { ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe', fontFile: 'missing.ttf' },
      { spawnProcess: fake.spawnProcess, fileExists, scratchRoot },
    )
    await composer.compose({ ...input, audio: false, burnCaptions: false })
    expect(fileExists).not.toHaveBeenCalled()
    expect(graphOf(fake.calls[0])).not.toContain('drawtext')
  })

  it('ffmpeg 失败时抛出错误并仍清理临时目录', async () => {
    const fake = createFakeSpawn(() => ({ exitCode: 1, stderr: 'bad filter' }))
    const composer = new FfmpegClipComposer(
      { ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe', fontFile: 'font.ttf' },
      { spawnProcess: fake.spawnProcess, fileExists: () => true, scratchRoot },
    )
    await expect(composer.compose({ ...input, audio: false })).rejects.toThrow('bad filter')
    expect(await readdir(scratchRoot)).toEqual([])
  })
})

describe('MockClipComposer', () => {
  it('同一输入输出相同占位字节，字幕、声音开关或字幕烧录开关变化时不同', async () => {
    const composer = new MockClipComposer()
    const first = await composer.compose(input)
    expect((await composer.compose(input)).video).toEqual(first.video)
    expect(first).toMatchObject({ width: 720, height: 720, engine: 'mock' })
    expect((await composer.compose({ ...input, audio: false })).video).not.toEqual(first.video)
    const recaptioned = {
      ...input,
      shots: [{ ...input.shots[0]!, caption: '新' }, input.shots[1]!],
    }
    expect((await composer.compose(recaptioned)).video).not.toEqual(first.video)
    expect((await composer.compose({ ...input, burnCaptions: false })).video).not.toEqual(
      first.video,
    )
  })
})

describe('createClipComposer', () => {
  const configOf = (values: Partial<Env>): ConfigService<Env, true> =>
    ({ get: (key: keyof Env) => values[key] }) as unknown as ConfigService<Env, true>

  it.each(['comfyui', 'dashscope'] as const)('%s 使用 FFmpeg 合成器', provider => {
    expect(
      createClipComposer(
        configOf({
          VIDEO_GEN_PROVIDER: provider,
          VIDEO_RENDERER: 'mock',
          FFMPEG_PATH: 'ffmpeg',
          FFPROBE_PATH: 'ffprobe',
        }),
      ),
    ).toBeInstanceOf(FfmpegClipComposer)
  })
})
