/**
 * @file 视频关键帧抽取器
 * @description 在每次分析独立的临时目录中写入视频，调用 ffprobe 读取时长与尺寸，再按计划逐帧调用 ffmpeg 抽取 JPEG 关键帧并读回，结束后清理临时目录。命令只通过 media/process.util 以数组参数执行。
 */
import { randomUUID } from 'crypto'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import type { ImageAsset } from '@integrations/integration.types'
import { runProcess, type SpawnProcess } from '../media/process.util'
import {
  buildFrameArgs,
  buildProbeArgs,
  frameFileName,
  parseProbeOutput,
  planFrameTimestamps,
  type VideoProbe,
} from './video-frames'

export const FRAME_COMMAND_TIMEOUT_MS = 60_000

export interface VideoFrameExtractorOptions {
  ffmpegPath: string
  ffprobePath: string
  timeoutMs?: number
}

export interface VideoFrameExtractorDeps {
  spawnProcess?: SpawnProcess
  /** 临时目录的父目录，默认 os.tmpdir() */
  scratchRoot?: string
}

export interface ExtractFramesInput {
  /** 用于临时目录命名与日志 */
  jobKey: string
  video: Buffer
  /** 视频文件扩展名（不含点），如 mp4 */
  extension: string
  frameCount: number
}

export interface ExtractedFrame {
  timeSec: number
  image: ImageAsset
}

export interface ExtractFramesResult {
  probe: VideoProbe
  frames: ExtractedFrame[]
}

export class VideoFrameExtractor {
  private readonly logger = new Logger(VideoFrameExtractor.name)

  constructor(
    private readonly options: VideoFrameExtractorOptions,
    private readonly deps: VideoFrameExtractorDeps = {},
  ) {}

  async extract(input: ExtractFramesInput): Promise<ExtractFramesResult> {
    const safeKey = input.jobKey.replace(/[^A-Za-z0-9_-]/g, '')
    const workDir = join(
      this.deps.scratchRoot ?? tmpdir(),
      `knowframe-analysis-${safeKey}-${randomUUID()}`,
    )
    await mkdir(workDir, { recursive: true })
    try {
      const inputFile = `source.${input.extension.replace(/[^A-Za-z0-9]/g, '') || 'mp4'}`
      await writeFile(join(workDir, inputFile), input.video)
      const timeoutMs = this.options.timeoutMs ?? FRAME_COMMAND_TIMEOUT_MS
      const { stdout } = await runProcess(this.options.ffprobePath, buildProbeArgs(inputFile), {
        label: 'ffprobe 读取视频信息',
        cwd: workDir,
        timeoutMs,
        spawnProcess: this.deps.spawnProcess,
      })
      const probe = parseProbeOutput(stdout)

      const frames: ExtractedFrame[] = []
      const timestamps = planFrameTimestamps(probe.durationSec, input.frameCount)
      for (const [index, timeSec] of timestamps.entries()) {
        const outputFile = frameFileName(index)
        await runProcess(
          this.options.ffmpegPath,
          buildFrameArgs({ inputFile, timeSec, outputFile }),
          {
            label: `ffmpeg 抽取第 ${index + 1} 帧`,
            cwd: workDir,
            timeoutMs,
            spawnProcess: this.deps.spawnProcess,
          },
        )
        const bytes = await this.readFrame(join(workDir, outputFile))
        if (bytes) frames.push({ timeSec, image: { bytes, extension: 'jpg' } })
      }
      if (frames.length === 0) throw new Error('未能从视频中抽取到关键帧')
      return { probe, frames }
    } finally {
      await this.removeScratchDir(workDir, input.jobKey)
    }
  }

  /** 定位到接近片尾的时间点时 ffmpeg 可能正常退出却不输出画面，这一帧直接跳过 */
  private async readFrame(filePath: string): Promise<Buffer | undefined> {
    try {
      const bytes = await readFile(filePath)
      return bytes.length > 0 ? bytes : undefined
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }

  private async removeScratchDir(workDir: string, jobKey: string): Promise<void> {
    try {
      await rm(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
    } catch (error) {
      this.logger.warn({
        msg: '清理视频分析临时目录失败',
        jobKey,
        workDir,
        reason: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
