/**
 * @file 视频下载 yt-dlp 适配器
 * @description 调用本机 yt-dlp 把视频页链接下载为单个视频文件：每次下载使用独立的临时目录，参数以数组传入且不经过 shell，按大小上限、超时与可选的 cookies 文件下载（画面不超过 1080p，音视频合并为 MP4），读回文件后删除临时目录。连接被重置、网络超时等瞬时网络错误在总超时内清空临时目录后自动重跑（默认最多 2 次）。yt-dlp 的常见失败（链接不支持、视频不存在、需要登录、超过大小）转为不可重试的 IntegrationError，网络类失败与超时可重试；超时时结束整个进程树。
 */
import { spawn, type ChildProcess, type SpawnOptions } from 'child_process'
import { randomUUID } from 'crypto'
import { mkdir, readdir, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import { IntegrationError } from '../../integration.error'
import type { EngineInfo } from '../../integration.types'
import type {
  DownloadVideoInput,
  DownloadVideoResult,
  VideoDownloadPort,
} from '../video-download.port'

const CAPABILITY = 'video-download'
const OUTPUT_BASENAME = 'video'
const OUTPUT_TAIL_LIMIT = 2000
/** 分析只需要看清画面与字幕，限制分辨率可以显著减小下载体积 */
const FORMAT_SELECTOR =
  'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b[height<=1080]/b'
/**
 * yt-dlp 的 --retries 只重试分片下载，打开视频页时连接被重置（常见于 TikTok 与代理不稳定）会直接退出，
 * 因此由适配器整体重跑
 */
const TRANSIENT_NETWORK_PATTERN =
  /(Connection (was )?reset|Connection aborted|Remote end closed|timed out|SSLError|curl: \((6|7|28|35|52|56)\)|getaddrinfo failed|Temporary failure in name resolution)/i
const DEFAULT_NETWORK_RETRY_DELAYS_MS: readonly number[] = [3000, 10000]

/** 与 child_process.spawn 相同的签名，测试中可替换为假实现 */
export type SpawnProcess = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess

export interface YtDlpAdapterOptions {
  binaryPath: string
  ffmpegPath: string
  /** Netscape 格式的 cookies 文件，部分平台需要登录态才能下载 */
  cookiesFile?: string
}

export interface YtDlpAdapterDeps {
  spawnProcess?: SpawnProcess
  /** 遇到瞬时网络错误时每次重跑前的等待时间，条数即最多重跑次数 */
  networkRetryDelaysMs?: readonly number[]
  /** 临时目录的父目录，默认 os.tmpdir() */
  scratchRoot?: string
}

interface CommandResult {
  exitCode: number | null
  outputTail: string
}

interface RetriedCommandResult extends CommandResult {
  retries: number
}

const FAILURE_RULES: { pattern: RegExp; message: string }[] = [
  { pattern: /Unsupported URL/i, message: '不支持该链接' },
  {
    pattern: /(sign in|log ?in|cookies|captcha)/i,
    message: '平台要求登录或验证才能下载，请在 YTDLP_COOKIES_FILE 中配置 cookies',
  },
  {
    pattern:
      /(Video unavailable|Private video|HTTP Error 404|removed|not available|does not exist)/i,
    message: '视频不存在或无法访问',
  },
]

function errorLinesOf(outputTail: string): string {
  return outputTail
    .split(/\r?\n/)
    .filter(line => line.startsWith('ERROR'))
    .join('\n')
}

/** 去掉 yt-dlp 附在每条错误后的“请报告问题、升级版本”提示，保留真正的原因 */
function failureDetail(outputTail: string): string {
  const detail = (errorLinesOf(outputTail) || outputTail)
    .replace(/;?\s*please report this issue on .*$/gim, '')
    .trim()
  return detail.slice(-500) || '无错误输出'
}

export function isTransientNetworkFailure(outputTail: string): boolean {
  const errorLines = errorLinesOf(outputTail) || outputTail
  return (
    TRANSIENT_NETWORK_PATTERN.test(errorLines) &&
    !FAILURE_RULES.some(rule => rule.pattern.test(errorLines))
  )
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** --ffmpeg-location 只接受路径；配置为命令名时交给 yt-dlp 自己在 PATH 中查找 */
const isPathLike = (value: string): boolean => /[\\/]/.test(value)

export function buildYtDlpArgs(input: {
  url: string
  maxBytes: number
  ffmpegPath: string
  cookiesFile?: string
}): string[] {
  return [
    '--no-playlist',
    '--no-progress',
    '--newline',
    '--restrict-filenames',
    '--no-part',
    '-f',
    FORMAT_SELECTOR,
    '--merge-output-format',
    'mp4',
    '--max-filesize',
    String(input.maxBytes),
    '--socket-timeout',
    '30',
    '--retries',
    '3',
    ...(isPathLike(input.ffmpegPath) ? ['--ffmpeg-location', input.ffmpegPath] : []),
    ...(input.cookiesFile ? ['--cookies', input.cookiesFile] : []),
    '-o',
    `${OUTPUT_BASENAME}.%(ext)s`,
    '--',
    input.url,
  ]
}

/** Windows 上 yt-dlp 由启动器拉起子进程并调用 ffmpeg 合并，需要 taskkill /T 一起结束 */
function killProcessTree(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid) {
    const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    })
    killer.on('error', () => child.kill())
    killer.unref()
  }
  child.kill('SIGKILL')
}

export class YtDlpVideoDownloadAdapter implements VideoDownloadPort {
  readonly engine: EngineInfo = { id: 'ytdlp', label: 'yt-dlp' }
  readonly simulated = false
  private readonly logger = new Logger(YtDlpVideoDownloadAdapter.name)

  constructor(
    private readonly options: YtDlpAdapterOptions,
    private readonly deps: YtDlpAdapterDeps = {},
  ) {}

  async download(input: DownloadVideoInput): Promise<DownloadVideoResult> {
    const workDir = await this.createWorkDir('download', input.jobKey)
    const startedAt = Date.now()
    try {
      const args = buildYtDlpArgs({
        url: input.url,
        maxBytes: input.maxBytes,
        ffmpegPath: this.options.ffmpegPath,
        cookiesFile: this.options.cookiesFile,
      })
      const result = await this.runWithNetworkRetry(
        args,
        workDir,
        input.timeoutMs,
        '视频下载',
        input.jobKey,
      )
      const file = await this.findOutput(workDir)
      if (result.exitCode !== 0 || !file) throw this.toFailure(result, input.maxBytes)

      const bytes = await readFile(join(workDir, file))
      if (bytes.length === 0) throw new IntegrationError(CAPABILITY, '下载到的视频文件为空', true)
      if (bytes.length > input.maxBytes) throw this.tooLarge(input.maxBytes)
      this.logger.log({
        msg: '视频下载完成',
        jobKey: input.jobKey,
        bytes: bytes.length,
        durationMs: Date.now() - startedAt,
      })
      return { bytes, extension: file.slice(OUTPUT_BASENAME.length + 1).toLowerCase() }
    } finally {
      await this.removeWorkDir(workDir, input.jobKey)
    }
  }

  private async createWorkDir(kind: string, jobKey: string): Promise<string> {
    const safeKey = jobKey.replace(/[^A-Za-z0-9_-]/g, '')
    const workDir = join(
      this.deps.scratchRoot ?? tmpdir(),
      `knowframe-${kind}-${safeKey}-${randomUUID()}`,
    )
    await mkdir(workDir, { recursive: true })
    return workDir
  }

  private async removeWorkDir(workDir: string, jobKey: string): Promise<void> {
    await rm(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(
      (error: unknown) =>
        this.logger.warn({
          msg: '清理 yt-dlp 临时目录失败',
          jobKey,
          reason: error instanceof Error ? error.message : String(error),
        }),
    )
  }

  private async runWithNetworkRetry(
    args: string[],
    workDir: string,
    timeoutMs: number,
    action: string,
    jobKey: string,
  ): Promise<RetriedCommandResult> {
    const deadline = Date.now() + timeoutMs
    const delays = this.deps.networkRetryDelaysMs ?? DEFAULT_NETWORK_RETRY_DELAYS_MS
    for (let retries = 0; ; retries += 1) {
      const result = await this.run(args, workDir, deadline - Date.now(), action, timeoutMs)
      const wait = delays[retries]
      if (
        result.exitCode === 0 ||
        wait === undefined ||
        !isTransientNetworkFailure(result.outputTail) ||
        deadline - Date.now() <= wait
      ) {
        return { ...result, retries }
      }
      this.logger.warn({
        msg: `${action}遇到网络错误，稍后重试`,
        jobKey,
        retry: retries + 1,
        reason: failureDetail(result.outputTail).slice(0, 200),
      })
      await delay(wait)
      // --no-part 时中断的下载会留下不完整的文件，yt-dlp 重跑时会把它当作已下载
      await rm(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
      await mkdir(workDir, { recursive: true })
    }
  }

  private networkFailureReason(result: RetriedCommandResult, action: string): string | null {
    if (result.exitCode === 0 || !isTransientNetworkFailure(result.outputTail)) return null
    const retried = result.retries > 0 ? `，已自动重试 ${result.retries} 次` : ''
    return `yt-dlp ${action}时网络连接失败（退出码 ${result.exitCode ?? '未知'}${retried}），连接被重置或超时，请检查网络或代理后重新提交`
  }

  private async findOutput(workDir: string): Promise<string | undefined> {
    const names = await readdir(workDir)
    return names.find(
      name =>
        name.startsWith(`${OUTPUT_BASENAME}.`) &&
        !/\.(part|ytdl|temp|tmp)$/i.test(name) &&
        !/\.f\d+\./.test(name),
    )
  }

  private tooLarge(maxBytes: number): IntegrationError {
    return new IntegrationError(
      CAPABILITY,
      `视频超过 ${Math.round(maxBytes / 1024 / 1024)} MB 上限`,
      false,
    )
  }

  private toFailure(result: RetriedCommandResult, maxBytes: number): IntegrationError {
    // 超过 --max-filesize 时 yt-dlp 跳过下载但正常退出
    if (/max-filesize|larger than max/i.test(result.outputTail)) return this.tooLarge(maxBytes)
    const detail = failureDetail(result.outputTail)
    const rule = FAILURE_RULES.find(item => item.pattern.test(errorLinesOf(result.outputTail)))
    if (rule) return new IntegrationError(CAPABILITY, `${rule.message}：${detail}`, false)
    const reason =
      this.networkFailureReason(result, '下载') ??
      (result.exitCode === 0
        ? 'yt-dlp 没有输出视频文件'
        : `yt-dlp 失败（退出码 ${result.exitCode ?? '未知'}）`)
    return new IntegrationError(CAPABILITY, `${reason}：${detail}`, true)
  }

  /** waitMs 为本次运行剩余可用的时间；超时提示中写配置的总超时 timeoutMs */
  private run(
    args: string[],
    cwd: string,
    waitMs: number,
    action: string,
    timeoutMs: number,
  ): Promise<CommandResult> {
    const spawnProcess = this.deps.spawnProcess ?? spawn
    return new Promise((resolve, reject) => {
      let outputTail = ''
      let settled = false
      const child = spawnProcess(this.options.binaryPath, args, {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const settle = (action: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        action()
      }
      const timer = setTimeout(
        () => {
          killProcessTree(child)
          settle(() =>
            reject(new IntegrationError(CAPABILITY, `${action}超时（${timeoutMs} ms）`, true)),
          )
        },
        Math.max(1, waitMs),
      )
      const collect = (chunk: string): void => {
        outputTail = (outputTail + chunk).slice(-OUTPUT_TAIL_LIMIT)
      }
      child.stdout?.setEncoding('utf8')
      child.stderr?.setEncoding('utf8')
      child.stdout?.on('data', collect)
      child.stderr?.on('data', collect)
      child.on('error', (error: NodeJS.ErrnoException) => {
        const missing = error.code === 'ENOENT'
        settle(() =>
          reject(
            new IntegrationError(
              CAPABILITY,
              missing
                ? `未找到 yt-dlp（${this.options.binaryPath}），请安装或配置 YTDLP_PATH`
                : `无法启动 yt-dlp：${error.message}`,
              !missing,
              { cause: error },
            ),
          ),
        )
      })
      child.on('close', (code: number | null) => {
        settle(() => resolve({ exitCode: code, outputTail: outputTail.trim() }))
      })
    })
  }
}
