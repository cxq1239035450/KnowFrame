/**
 * @file 媒体探测适配器测试
 * @description 验证 mock 按 WAV 文件头确定性地算出时长、其他格式时长为空，ffprobe 适配器的参数构造、输出解析（时长、音轨、非法输出），以及启动失败、非零退出转为 IntegrationError 并删除临时文件。
 */
import { EventEmitter } from 'events'
import { mkdtemp, readdir, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { PassThrough } from 'stream'
import type { ChildProcess } from 'child_process'
import {
  buildFfprobeArgs,
  FfprobeMediaProbeAdapter,
  parseFfprobeOutput,
  type SpawnProcess,
} from '../media-probe/adapters/ffprobe.adapter'
import { MockMediaProbeAdapter, wavDurationSec } from '../media-probe/adapters/mock.adapter'
import { IntegrationError } from '../integration.error'

function wav(seconds: number, rate = 8000): Buffer {
  const data = Math.round(seconds * rate) * 2
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + data, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(data, 40)
  return Buffer.concat([header, Buffer.alloc(data)])
}

function fakeSpawn(result: { stdout?: string; code?: number; error?: NodeJS.ErrnoException }): {
  spawnProcess: SpawnProcess
  calls: string[][]
} {
  const calls: string[][] = []
  const spawnProcess: SpawnProcess = (_command, args) => {
    calls.push([...args])
    const child = new EventEmitter() as ChildProcess
    const stdout = new PassThrough()
    const stderr = new PassThrough()
    Object.assign(child, { stdout, stderr, kill: () => true })
    setImmediate(() => {
      if (result.error) {
        child.emit('error', result.error)
        return
      }
      stdout.end(result.stdout ?? '')
      stderr.end('bad file')
      setImmediate(() => child.emit('close', result.code ?? 0))
    })
    return child
  }
  return { spawnProcess, calls }
}

describe('media-probe 适配器', () => {
  let scratch: string

  beforeEach(async () => {
    scratch = await mkdtemp(join(tmpdir(), 'knowframe-probe-test-'))
  })

  afterEach(async () => {
    await rm(scratch, { recursive: true, force: true })
  })

  it('mock 按 WAV 文件头算出时长，其他格式时长为空', async () => {
    const mock = new MockMediaProbeAdapter()
    expect(wavDurationSec(wav(1.5))).toBe(1.5)
    expect(await mock.probeAudio({ bytes: wav(2), extension: 'wav' })).toEqual({
      durationSec: 2,
      hasAudio: true,
    })
    expect(await mock.probeAudio({ bytes: Buffer.from('ID3....'), extension: 'mp3' })).toEqual({
      durationSec: null,
      hasAudio: true,
    })
    expect(wavDurationSec(Buffer.from('RIFF0000WAVE'))).toBeNull()
  })

  it('解析 ffprobe 输出的时长与音轨，拒绝非法输出', () => {
    expect(buildFfprobeArgs('a.mp3')).toEqual([
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=codec_type',
      '-of',
      'json',
      'a.mp3',
    ])
    expect(
      parseFfprobeOutput(
        JSON.stringify({ streams: [{ codec_type: 'audio' }], format: { duration: '61.2345' } }),
      ),
    ).toEqual({ durationSec: 61.235, hasAudio: true })
    expect(
      parseFfprobeOutput(JSON.stringify({ streams: [{ codec_type: 'video' }], format: {} })),
    ).toEqual({ durationSec: null, hasAudio: false })
    expect(() => parseFfprobeOutput('not json')).toThrow(IntegrationError)
  })

  it('调用 ffprobe 后删除临时文件；找不到程序与解析失败均不可重试', async () => {
    const ok = fakeSpawn({
      stdout: JSON.stringify({ streams: [{ codec_type: 'audio' }], format: { duration: '3' } }),
    })
    const adapter = new FfprobeMediaProbeAdapter(
      { ffprobePath: 'ffprobe' },
      { spawnProcess: ok.spawnProcess, scratchRoot: scratch },
    )
    expect(await adapter.probeAudio({ bytes: wav(3), extension: 'wav' })).toEqual({
      durationSec: 3,
      hasAudio: true,
    })
    expect(ok.calls[0]?.at(-1)).toMatch(/knowframe-probe-.+\.wav$/)
    expect(await readdir(scratch)).toEqual([])

    const missing = Object.assign(new Error('spawn ffprobe ENOENT'), { code: 'ENOENT' })
    const notFound = new FfprobeMediaProbeAdapter(
      { ffprobePath: 'ffprobe' },
      { spawnProcess: fakeSpawn({ error: missing }).spawnProcess, scratchRoot: scratch },
    )
    await expect(notFound.probeAudio({ bytes: wav(1), extension: 'wav' })).rejects.toMatchObject({
      retryable: false,
    })

    const broken = new FfprobeMediaProbeAdapter(
      { ffprobePath: 'ffprobe' },
      { spawnProcess: fakeSpawn({ code: 1 }).spawnProcess, scratchRoot: scratch },
    )
    await expect(broken.probeAudio({ bytes: wav(1), extension: 'wav' })).rejects.toThrow(
      'ffprobe 无法解析文件',
    )
    expect(await readdir(scratch)).toEqual([])
  })
})
