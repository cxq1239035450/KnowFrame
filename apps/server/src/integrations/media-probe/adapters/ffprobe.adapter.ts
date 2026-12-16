/**
 * @file 媒体探测 ffprobe 适配器
 * @description 调用本机 ffprobe 读取音频时长与音频流：把文件写入独立的临时文件，参数以数组传入且不经过 shell，超时结束进程，读完删除临时文件。ffprobe 输出经 Zod 校验；找不到 ffprobe、超时与无法解析的输出转为 IntegrationError（找不到 ffprobe 与文件无法解析不可重试，超时可重试）。
 */
import { spawn, type ChildProcess, type SpawnOptions } from 'child_process'
import { randomUUID } from 'crypto'
import { rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { z } from 'zod'
import { IntegrationError } from '../../integration.error'
import type { EngineInfo } from '../../integration.types'
import type { AudioProbeResult, MediaProbePort, ProbeAudioInput } from '../media-probe.port'

const CAPABILITY = 'media-probe'
const DEFAULT_TIMEOUT_MS = 30_000
const OUTPUT_LIMIT = 64 * 1024

export type SpawnProcess = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess

const ProbeOutputSchema = z.object({
  streams: z.array(z.object({ codec_type: z.string().optional() })).default([]),
  format: z.object({ duration: z.coerce.number().optional() }).optional(),
})

export function buildFfprobeArgs(filePath: string): string[] {
  return [
    '-v',
    'error',
    '-show_entries',
    'format=duration:stream=codec_type',
    '-of',
    'json',
    filePath,
  ]
}

export function parseFfprobeOutput(stdout: string): AudioProbeResult {
  let json: unknown
  try {
    json = JSON.parse(stdout)
  } catch (error) {
    throw new IntegrationError(CAPABILITY, 'ffprobe 输出不是合法 JSON', false, { cause: error })
  }
  const parsed = ProbeOutputSchema.safeParse(json)
  if (!parsed.success) throw new IntegrationError(CAPABILITY, 'ffprobe 输出格式不符', false)
  const duration = parsed.data.format?.duration
  return {
    durationSec:
      duration !== undefined && Number.isFinite(duration) && duration > 0
        ? Math.round(duration * 1000) / 1000
        : null,
    hasAudio: parsed.data.streams.some(stream => stream.codec_type === 'audio'),
  }
}

export interface FfprobeAdapterOptions {
  ffprobePath: string
  timeoutMs?: number
}

export interface FfprobeAdapterDeps {
  spawnProcess?: SpawnProcess
  scratchRoot?: string
}

export class FfprobeMediaProbeAdapter implements MediaProbePort {
  readonly engine: EngineInfo = { id: 'ffprobe', label: '本机 ffprobe' }

  constructor(
    private readonly options: FfprobeAdapterOptions,
    private readonly deps: FfprobeAdapterDeps = {},
  ) {}

  async probeAudio(input: ProbeAudioInput): Promise<AudioProbeResult> {
    const safeExtension = input.extension.replace(/[^a-z0-9]/gi, '') || 'bin'
    const file = join(
      this.deps.scratchRoot ?? tmpdir(),
      `knowframe-probe-${randomUUID()}.${safeExtension}`,
    )
    await writeFile(file, input.bytes)
    try {
      return parseFfprobeOutput(await this.run(buildFfprobeArgs(file)))
    } finally {
      await rm(file, { force: true, maxRetries: 3, retryDelay: 100 }).catch(() => undefined)
    }
  }

  private run(args: string[]): Promise<string> {
    const spawnProcess = this.deps.spawnProcess ?? spawn
    const timeoutMs = this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    return new Promise((resolve, reject) => {
      let stdout = ''
      let stderr = ''
      let settled = false
      const child = spawnProcess(this.options.ffprobePath, args, {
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
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        settle(() =>
          reject(new IntegrationError(CAPABILITY, `ffprobe 超时（${timeoutMs} ms）`, true)),
        )
      }, timeoutMs)
      child.stdout?.setEncoding('utf8')
      child.stderr?.setEncoding('utf8')
      child.stdout?.on('data', (chunk: string) => {
        stdout = (stdout + chunk).slice(0, OUTPUT_LIMIT)
      })
      child.stderr?.on('data', (chunk: string) => {
        stderr = (stderr + chunk).slice(-2000)
      })
      child.on('error', (error: NodeJS.ErrnoException) => {
        const missing = error.code === 'ENOENT'
        settle(() =>
          reject(
            new IntegrationError(
              CAPABILITY,
              missing
                ? `未找到 ffprobe（${this.options.ffprobePath}），请安装 FFmpeg 或配置 FFPROBE_PATH`
                : `无法启动 ffprobe：${error.message}`,
              !missing,
              { cause: error },
            ),
          ),
        )
      })
      child.on('close', (code: number | null) => {
        settle(() =>
          code === 0
            ? resolve(stdout)
            : reject(
                new IntegrationError(
                  CAPABILITY,
                  `ffprobe 无法解析文件（退出码 ${code ?? '未知'}）：${stderr.trim().slice(-300)}`,
                  false,
                ),
              ),
        )
      })
    })
  }
}
