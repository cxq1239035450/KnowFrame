/**
 * @file 本地剪辑音轨与片头单轮合成测试
 * @description 验证旁白音轨裁去首尾静音、1.25 倍以内弹性贴窗重采样、纯标点空句跳过、输出语种透传，以及 FfmpegClipComposer 旁白前置快速失败与片头单轮烧录免全片二次重编码。
 */
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OutputLanguage } from '@knowframe/shared'
import { FfmpegClipComposer } from '../compose/ffmpeg-clip-composer'
import {
  fitPcmToWindow,
  hasSpeakableText,
  TRACK_RATE,
  trimPcmSilence,
  writeSpeech,
} from '../compose/local-soundtrack'
import { createFakeSpawn } from './media-fake-spawn'

function makeVoicePcm(leadSilenceSamples: number, activeSamples: number, tailSilenceSamples: number): Buffer {
  const total = leadSilenceSamples + activeSamples + tailSilenceSamples
  const buf = Buffer.alloc(total * 2)
  for (let i = 0; i < activeSamples; i++) {
    buf.writeInt16LE(6000, (leadSilenceSamples + i) * 2)
  }
  return buf
}

describe('local-soundtrack & single-pass titleCard', () => {
  let scratch: string

  beforeEach(async () => {
    scratch = await mkdtemp(join(tmpdir(), 'knowframe-soundtrack-test-'))
  })

  afterEach(async () => {
    await rm(scratch, { recursive: true, force: true })
  })

  it('识别可朗读文本，裁去真实语音首尾静音并在 1.25x 内压缩贴窗', () => {
    expect(hasSpeakableText('... — ！？')).toBe(false)
    expect(hasSpeakableText('100% Tested')).toBe(true)

    const padded = makeVoicePcm(6000, TRACK_RATE, 6000)
    const trimmed = trimPcmSilence(padded)
    expect(trimmed.length).toBeLessThan(padded.length)

    // 1.2 秒有效语音可在 1.25x 内贴合 1.0 秒时窗；1.5 秒则超出上限返回 null
    const slightlyLong = makeVoicePcm(0, Math.round(TRACK_RATE * 1.2), 0)
    const fitted = fitPcmToWindow(slightlyLong, TRACK_RATE)
    expect(fitted?.length).toBe(TRACK_RATE * 2)

    const tooLong = makeVoicePcm(0, Math.round(TRACK_RATE * 1.5), 0)
    expect(fitPcmToWindow(tooLong, TRACK_RATE)).toBeNull()
  })

  it('跳过纯标点字幕并将任务输出语言透传给 TTS 适配器', async () => {
    const synthesizeCues = jest.fn(async () => [makeVoicePcm(2000, 10000, 2000)])
    const outPath = join(scratch, 'voice.pcm')
    await writeSpeech(
      outPath,
      {
        clips: [],
        shots: [
          { startSec: 0, endSec: 1, visual: 'a', caption: '……' },
          { startSec: 1, endSec: 2.5, visual: 'b', caption: 'Request a quote today' },
        ],
        durationSec: 2.5,
        aspectRatio: '16:9',
        audio: false,
        burnCaptions: true,
        language: OutputLanguage.EN,
        jobKey: 'tts-lang',
      },
      { synthesize: jest.fn(), synthesizeCues },
    )
    expect(synthesizeCues).toHaveBeenCalledWith(
      [{ text: 'Request a quote today', durationSec: 1.5 }],
      OutputLanguage.EN,
    )
    expect((await stat(outPath)).size).toBe(Math.round(2.5 * TRACK_RATE) * 2)
  })

  it('片头在首轮合成中一并烧录不二次重编码，旁白超长时在启动 ffmpeg 前快速失败', async () => {
    const fake = createFakeSpawn(async call => {
      const output = call.args.at(-1) as string
      await writeFile(output, 'mp4-bytes')
      return { exitCode: 0 }
    })
    const synthesizeCues = jest
      .fn()
      .mockResolvedValueOnce([makeVoicePcm(0, TRACK_RATE * 3, 0)])
      .mockResolvedValueOnce([makeVoicePcm(0, Math.round(TRACK_RATE * 0.8), 0)])

    const composer = new FfmpegClipComposer(
      {
        ffmpegPath: 'ffmpeg',
        ffprobePath: 'ffprobe',
        fontFile: 'font.ttf',
        tts: { synthesize: jest.fn(), synthesizeCues },
      },
      { spawnProcess: fake.spawnProcess, fileExists: () => true, scratchRoot: scratch },
    )

    const baseInput = {
      clips: [{ shotIndex: 0, video: Buffer.from('clip-0'), hasAudio: false }],
      shots: [{ startSec: 0, endSec: 2, visual: 'v', caption: '测试台词' }],
      durationSec: 2,
      aspectRatio: '16:9' as const,
      audio: false,
      burnCaptions: false,
      title: '片头标题',
      jobKey: 'fast-fail',
    }

    // 第 1 次：旁白超出 2 秒 * 1.25x，尚未启动任何 ffmpeg 子进程即失败返回
    await expect(
      composer.compose({ ...baseInput, finish: { titleCard: true, narration: true } }),
    ).rejects.toThrow('第 1 条字幕')
    expect(fake.calls).toHaveLength(0)

    // 第 2 次：仅开启片头 titleCard，只调用 1 次 ffmpeg，不触发第二次全片 libx264 重编码
    await composer.compose({ ...baseInput, finish: { titleCard: true } })
    expect(fake.calls).toHaveLength(1)
    expect(fake.calls[0]?.args.join(' ')).toContain('title.txt')

    // 第 3 次：同时开启片头与旁白，第 2 次 ffmpeg（混音）使用 -c:v copy 复用已编码画面
    fake.calls.length = 0
    await composer.compose({ ...baseInput, finish: { titleCard: true, narration: true } })
    expect(fake.calls).toHaveLength(2)
    expect(fake.calls[1]?.args).toEqual(expect.arrayContaining(['-c:v', 'copy']))
  })
})
