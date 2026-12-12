/**
 * @file 视频下载适配器测试
 * @description 验证 mock 适配器返回内置样例视频（标记为样例，sha256 与迁移回填用的一致）且对 .invalid 域名报不可重试错误；yt-dlp 适配器的参数组装、在独立临时目录中读回下载文件并清理、常见失败（不支持的链接、需要登录、超过大小上限、找不到 yt-dlp）为不可重试错误，网络类失败与超时可重试，连接被重置等瞬时网络错误清空临时目录后自动重跑、用尽后说明已重试次数。用假进程替代真实的 yt-dlp。
 */
import type { ChildProcess, SpawnOptions } from 'child_process'
import { createHash } from 'crypto'
import { EventEmitter } from 'events'
import { mkdtemp, readdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { PassThrough } from 'stream'
import { Logger } from '@nestjs/common'
import { MOCK_VIDEO_SHA256 } from '../../migrations/1796723500000-VideoAnalysisMediaSimulated'
import { IntegrationError } from '../integration.error'
import { MOCK_VIDEO_BYTES, MockVideoDownloadAdapter } from '../video-download/adapters/mock.adapter'
import {
  buildYtDlpArgs,
  isTransientNetworkFailure,
  type SpawnProcess,
  YtDlpVideoDownloadAdapter,
} from '../video-download/adapters/ytdlp.adapter'

interface FakeOutcome {
  exitCode: number
  stderr?: string
  /** 写入工作目录的文件 */
  files?: Record<string, Buffer>
  delayMs?: number
}

interface FakeCall {
  command: string
  args: string[]
  cwd: string
}

type Outcome = FakeOutcome | Error

/** 传入数组时按调用顺序依次返回，超出后重复最后一个 */
function fakeSpawn(outcomes: Outcome | Outcome[]): {
  spawnProcess: SpawnProcess
  calls: FakeCall[]
} {
  const calls: FakeCall[] = []
  const list = Array.isArray(outcomes) ? outcomes : [outcomes]
  const spawnProcess: SpawnProcess = (command, args, options: SpawnOptions) => {
    const cwd = String(options.cwd)
    calls.push({ command, args: [...args], cwd })
    const outcome = list[Math.min(calls.length, list.length) - 1] as Outcome
    const stdout = new PassThrough()
    const stderr = new PassThrough()
    const child = Object.assign(new EventEmitter(), {
      stdout,
      stderr,
      pid: undefined,
      kill: (): boolean => true,
    })
    setTimeout(
      () => {
        if (outcome instanceof Error) {
          child.emit('error', outcome)
          return
        }
        void Promise.all(
          Object.entries(outcome.files ?? {}).map(([name, body]) =>
            writeFile(join(cwd, name), body),
          ),
        ).then(() => {
          if (outcome.stderr) stderr.write(outcome.stderr)
          stdout.end()
          stderr.end()
          setImmediate(() => child.emit('close', outcome.exitCode))
        })
      },
      outcome instanceof Error ? 0 : (outcome.delayMs ?? 0),
    )
    return child as unknown as ChildProcess
  }
  return { spawnProcess, calls }
}

const RESET_ERROR =
  "ERROR: [TikTok] 7710329461396294925: Unable to download webpage: Failed to perform, curl: (35) Recv failure: Connection was reset. (caused by SSLError('Failed to perform, curl: (35) Recv failure: Connection was reset.')); please report this issue on  https://github.com/yt-dlp/yt-dlp/issues?q= , filling out the appropriate issue template. Confirm you are on the latest version using  yt-dlp -U"

const INPUT = {
  url: 'https://www.douyin.com/video/123',
  maxBytes: 1024 * 1024,
  timeoutMs: 5000,
  jobKey: 'a1-run-1',
}

async function expectIntegrationError(
  promise: Promise<unknown>,
  retryable: boolean,
  message: RegExp,
): Promise<void> {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  )
  expect(error).toBeInstanceOf(IntegrationError)
  expect(error).toMatchObject({ capability: 'video-download', retryable })
  expect((error as Error).message).toMatch(message)
}

describe('MockVideoDownloadAdapter', () => {
  it('任何链接都返回内置的 MP4 样例视频', async () => {
    const result = await new MockVideoDownloadAdapter().download(INPUT)
    expect(result.extension).toBe('mp4')
    expect(result.bytes.subarray(4, 8).toString('latin1')).toBe('ftyp')
    expect(result.bytes.equals(MOCK_VIDEO_BYTES)).toBe(true)
  })

  it('标记为样例视频，内容与迁移回填时识别样例视频用的 sha256 一致', () => {
    expect(new MockVideoDownloadAdapter().simulated).toBe(true)
    expect(createHash('sha256').update(MOCK_VIDEO_BYTES).digest('hex')).toBe(MOCK_VIDEO_SHA256)
  })

  it('.invalid 域名模拟视频不存在，超过上限时报错，均不可重试', async () => {
    const adapter = new MockVideoDownloadAdapter()
    await expectIntegrationError(
      adapter.download({ ...INPUT, url: 'https://gone.invalid/v/1' }),
      false,
      /不存在/,
    )
    await expectIntegrationError(adapter.download({ ...INPUT, maxBytes: 10 }), false, /上限/)
  })
})

describe('YtDlpVideoDownloadAdapter', () => {
  let scratchRoot: string

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    scratchRoot = await mkdtemp(join(tmpdir(), 'kf-ytdlp-spec-'))
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    await rm(scratchRoot, { recursive: true, force: true })
  })

  const adapterWith = (
    outcome: Outcome | Outcome[],
    options: Partial<{ ffmpegPath: string; cookiesFile: string }> = {},
  ) => {
    const fake = fakeSpawn(outcome)
    const adapter = new YtDlpVideoDownloadAdapter(
      { binaryPath: 'yt-dlp', ffmpegPath: 'ffmpeg', ...options },
      { spawnProcess: fake.spawnProcess, scratchRoot, networkRetryDelaysMs: [0, 0] },
    )
    return { adapter, calls: fake.calls }
  }

  it('组装参数：链接放在 -- 之后，带大小上限；ffmpeg 为路径时传 --ffmpeg-location，可带 cookies', () => {
    const args = buildYtDlpArgs({ ...INPUT, ffmpegPath: 'ffmpeg' })
    expect(args.slice(-2)).toEqual(['--', INPUT.url])
    expect(args).toEqual(expect.arrayContaining(['--no-playlist', '--max-filesize', '1048576']))
    expect(args).not.toContain('--ffmpeg-location')
    expect(args).not.toContain('--cookies')

    const withPaths = buildYtDlpArgs({
      ...INPUT,
      ffmpegPath: 'C:\\ffmpeg\\bin\\ffmpeg.exe',
      cookiesFile: 'C:\\cookies.txt',
    })
    expect(withPaths).toEqual(
      expect.arrayContaining(['--ffmpeg-location', 'C:\\ffmpeg\\bin\\ffmpeg.exe']),
    )
    expect(withPaths).toEqual(expect.arrayContaining(['--cookies', 'C:\\cookies.txt']))
  })

  it('在独立临时目录中下载，读回合并后的视频文件并清理目录', async () => {
    const body = Buffer.from('fake-mp4')
    const { adapter, calls } = adapterWith({
      exitCode: 0,
      files: { 'video.mp4': body, 'video.f140.m4a': Buffer.from('audio') },
    })
    await expect(adapter.download(INPUT)).resolves.toEqual({ bytes: body, extension: 'mp4' })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.command).toBe('yt-dlp')
    expect(calls[0]?.cwd.startsWith(join(scratchRoot, 'knowframe-download-a1-run-1-'))).toBe(true)
    expect(await readdir(scratchRoot)).toEqual([])
  })

  it('不支持的链接、需要登录与超过大小上限为不可重试错误', async () => {
    await expectIntegrationError(
      adapterWith({
        exitCode: 1,
        stderr: 'ERROR: Unsupported URL: https://x.com/a',
      }).adapter.download(INPUT),
      false,
      /不支持该链接/,
    )
    await expectIntegrationError(
      adapterWith({
        exitCode: 1,
        stderr: 'ERROR: [Douyin] 123: Fresh cookies (not necessarily logged in) are needed',
      }).adapter.download(INPUT),
      false,
      /YTDLP_COOKIES_FILE/,
    )
    await expectIntegrationError(
      adapterWith({
        exitCode: 0,
        stderr:
          '[download] File is larger than max-filesize (2000000 bytes > 1048576 bytes). Aborting.',
      }).adapter.download(INPUT),
      false,
      /1 MB 上限/,
    )
    await expectIntegrationError(
      adapterWith({
        exitCode: 0,
        files: { 'video.mp4': Buffer.alloc(INPUT.maxBytes + 1) },
      }).adapter.download(INPUT),
      false,
      /上限/,
    )
  })

  it('找不到 yt-dlp 时不可重试；网络失败与超时可重试', async () => {
    const missing = Object.assign(new Error('spawn yt-dlp ENOENT'), { code: 'ENOENT' })
    await expectIntegrationError(adapterWith(missing).adapter.download(INPUT), false, /YTDLP_PATH/)
    await expectIntegrationError(
      adapterWith({
        exitCode: 1,
        stderr:
          'ERROR: Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>',
      }).adapter.download(INPUT),
      true,
      /退出码 1/,
    )
    await expectIntegrationError(
      adapterWith({ exitCode: 0, delayMs: 200 }).adapter.download({ ...INPUT, timeoutMs: 20 }),
      true,
      /超时/,
    )
  })

  it('连接被重置时清空临时目录后重跑，成功则正常返回', async () => {
    const body = Buffer.from('fake-webm')
    const { adapter, calls } = adapterWith([
      { exitCode: 1, stderr: RESET_ERROR, files: { 'video.mp4': Buffer.from('partial') } },
      { exitCode: 0, files: { 'video.webm': body } },
    ])
    await expect(adapter.download(INPUT)).resolves.toEqual({ bytes: body, extension: 'webm' })
    expect(calls).toHaveLength(2)
    expect(calls[1]?.cwd).toBe(calls[0]?.cwd)
    expect(await readdir(scratchRoot)).toEqual([])
  })

  it('网络错误重跑用尽后报可重试错误，说明已重试次数并去掉 yt-dlp 的报告提示', async () => {
    const { adapter, calls } = adapterWith({ exitCode: 1, stderr: RESET_ERROR })
    const error = await adapter.download(INPUT).catch((caught: unknown) => caught)
    expect(calls).toHaveLength(3)
    expect(error).toMatchObject({ capability: 'video-download', retryable: true })
    expect((error as Error).message).toMatch(/网络连接失败（退出码 1，已自动重试 2 次）/)
    expect((error as Error).message).toContain('Connection was reset')
    expect((error as Error).message).not.toMatch(/please report this issue/i)
  })

  it('不可重试的失败与非网络错误不重跑', async () => {
    const login = adapterWith({
      exitCode: 1,
      stderr: 'ERROR: [TikTok] 1: Connection was reset; log in with cookies',
    })
    await expectIntegrationError(login.adapter.download(INPUT), false, /YTDLP_COOKIES_FILE/)
    expect(login.calls).toHaveLength(1)
    const other = adapterWith({ exitCode: 1, stderr: 'ERROR: [TikTok] 1: Unable to extract data' })
    await expectIntegrationError(other.adapter.download(INPUT), true, /退出码 1/)
    expect(other.calls).toHaveLength(1)
  })

  it('识别常见的瞬时网络错误', () => {
    expect(isTransientNetworkFailure(RESET_ERROR)).toBe(true)
    expect(isTransientNetworkFailure('ERROR: Read timed out.')).toBe(true)
    expect(isTransientNetworkFailure('ERROR: Unsupported URL: https://x.com/a')).toBe(false)
  })
})
