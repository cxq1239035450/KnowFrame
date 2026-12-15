/**
 * @file 本地命令执行工具
 * @description 视频渲染器调用 ffmpeg、ffprobe、Remotion CLI 的唯一入口：参数以数组传入且不经过 shell，支持工作目录、超时与取消，保留输出尾部供排错；通过 POSIX 进程组或 Windows taskkill 清理超时或取消的命令及其后代。
 */
import { spawn, type ChildProcess, type SpawnOptions } from 'child_process'
import { VideoRenderError } from './video-render.error'

/** 与 child_process.spawn 相同的签名，测试中可替换为假实现 */
export type SpawnProcess = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess

export const OUTPUT_TAIL_LIMIT = 4000
/** ffprobe 等命令通过 stdout 返回结构化结果，需要完整保留；设上限防止异常输出占满内存 */
const MAX_STDOUT_CHARS = 1024 * 1024

export interface ProcessErrorFlags {
  outputTail?: string
  timedOut?: boolean
  cancelled?: boolean
}

export class ProcessError extends VideoRenderError {
  readonly outputTail: string
  readonly timedOut: boolean
  readonly cancelled: boolean

  constructor(message: string, flags: ProcessErrorFlags = {}) {
    super(message)
    this.name = 'ProcessError'
    this.outputTail = flags.outputTail ?? ''
    this.timedOut = flags.timedOut ?? false
    this.cancelled = flags.cancelled ?? false
  }
}

export interface RunProcessOptions {
  /** 出现在错误消息中的步骤名称，例如“ffmpeg 渲染” */
  label: string
  cwd?: string
  timeoutMs: number
  signal?: AbortSignal
  platform?: NodeJS.Platform
  killGroup?: typeof process.kill
  spawnProcess?: SpawnProcess
}

export interface RunProcessResult {
  stdout: string
  /** stdout 与 stderr 合并后的末尾 OUTPUT_TAIL_LIMIT 个字符 */
  outputTail: string
}

/** Windows 上 child.kill 只结束直接子进程，Remotion 拉起的浏览器等孙进程需要 taskkill /T 一起结束 */
export function killProcessTree(
  child: ChildProcess,
  options: Pick<RunProcessOptions, 'platform' | 'killGroup' | 'spawnProcess'> = {},
): void {
  if ((options.platform ?? process.platform) === 'win32' && child.pid) {
    const killer = (options.spawnProcess ?? spawn)(
      'taskkill',
      ['/PID', String(child.pid), '/T', '/F'],
      {
        windowsHide: true,
        stdio: 'ignore',
      },
    )
    killer.on('error', () => child.kill())
    killer.on('exit', code => {
      if (code !== 0) child.kill('SIGKILL')
    })
    killer.unref()
  } else if (child.pid) {
    const killGroup = options.killGroup ?? process.kill
    try {
      killGroup(-child.pid, 'SIGKILL')
    } catch {
      child.kill('SIGKILL')
    }
  } else {
    child.kill('SIGKILL')
  }
  child.stdout?.destroy()
  child.stderr?.destroy()
  child.unref()
}

export function runProcess(
  command: string,
  args: readonly string[],
  options: RunProcessOptions,
): Promise<RunProcessResult> {
  const { label, cwd, timeoutMs, signal } = options
  const spawnProcess = options.spawnProcess ?? spawn
  if (signal?.aborted) {
    return Promise.reject(new ProcessError(`${label}已取消`, { cancelled: true }))
  }

  return new Promise((resolve, reject) => {
    let stdout = ''
    let outputTail = ''
    let settled = false
    const child = spawnProcess(command, args, {
      cwd,
      shell: false,
      detached: (options.platform ?? process.platform) !== 'win32',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    const finish = (error?: ProcessError): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve({ stdout, outputTail: outputTail.trim() })
    }

    const abort = (): void => {
      killProcessTree(child, options)
      finish(new ProcessError(`${label}已取消`, { outputTail: outputTail.trim(), cancelled: true }))
    }

    const timer = setTimeout(() => {
      killProcessTree(child, options)
      finish(
        new ProcessError(`${label}超时（${timeoutMs} ms）`, {
          outputTail: outputTail.trim(),
          timedOut: true,
        }),
      )
    }, timeoutMs)
    signal?.addEventListener('abort', abort, { once: true })

    const collectTail = (chunk: string): void => {
      outputTail = (outputTail + chunk).slice(-OUTPUT_TAIL_LIMIT)
    }
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      if (stdout.length < MAX_STDOUT_CHARS) stdout += chunk
      collectTail(chunk)
    })
    child.stderr?.on('data', collectTail)
    child.on('error', error => {
      finish(
        new ProcessError(`无法启动${label}进程（${command}）：${error.message}`, {
          outputTail: outputTail.trim(),
        }),
      )
    })
    child.on('close', (code: number | null, exitSignal: NodeJS.Signals | null) => {
      if (code === 0) {
        finish()
        return
      }
      const tail = outputTail.trim()
      finish(
        new ProcessError(
          `${label}失败（退出码 ${code ?? exitSignal ?? '未知'}）：${tail || '无错误输出'}`,
          {
            outputTail: tail,
          },
        ),
      )
    })
  })
}
