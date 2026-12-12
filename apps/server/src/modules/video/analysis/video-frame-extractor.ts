/**
 * @file 视频关键帧抽取器
 * @description 在每次分析独立的临时目录中写入视频，调用 ffprobe 读取时长与尺寸，用 ffmpeg 检测镜头切换并按镜头规划关键帧（检测失败时按一镜到底规划），再逐帧调用 ffmpeg 抽取 JPEG 关键帧并读回，结束后清理临时目录。命令只通过 media/process.util 以数组参数执行。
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
  buildSceneDetectArgs,
  frameFileName,
  type FrameRole,
  parseProbeOutput,
  parseSceneCuts,
  planSceneFrames,
  type ShotSpan,
  type VideoProbe,
} from './video-frames'

export const FRAME_COMMAND_TIMEOUT_MS = 60_000
/** 镜头检测需要解码整段视频，比单帧抽取慢 */
export const SCENE_DETECT_TIMEOUT_MS = 180_000
const SCENE_FILE = 'scenes.txt'

export interface VideoFrameExtractorOptions {
  ffmpegPath: string
  ffprobePath: string
  timeoutMs?: number
  sceneTimeoutMs?: number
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
  /** 至少抽取的关键帧数（镜头太少时按时长均匀补足） */
  minFrames: number
  maxFrames: number
  /** 镜头切换检测阈值（ffmpeg scene 分数） */
  sceneThreshold: number
}

export interface ExtractedFrame {
  timeSec: number
  /** 所属镜头在 shots 中的下标；没有镜头划分时为 null */
  shot: number | null
  role: FrameRole
  image: ImageAsset
}

export interface ExtractFramesResult {
  probe: VideoProbe
  /** 镜头切换检测划分出的镜头；时长未知时为空 */
  shots: ShotSpan[]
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
      const cuts = probe.durationSec
        ? await this.detectCuts(workDir, inputFile, input.sceneThreshold, input.jobKey)
        : []
      const plan = planSceneFrames(probe.durationSec, cuts, {
        minFrames: input.minFrames,
        maxFrames: input.maxFrames,
      })

      const frames: ExtractedFrame[] = []
      for (const [index, planned] of plan.frames.entries()) {
        const outputFile = frameFileName(index)
        await runProcess(
          this.options.ffmpegPath,
          buildFrameArgs({ inputFile, timeSec: planned.timeSec, outputFile }),
          {
            label: `ffmpeg 抽取第 ${index + 1} 帧`,
            cwd: workDir,
            timeoutMs,
            spawnProcess: this.deps.spawnProcess,
          },
        )
        const bytes = await this.readFrame(join(workDir, outputFile))
        if (bytes) frames.push({ ...planned, image: { bytes, extension: 'jpg' } })
      }
      if (frames.length === 0) throw new Error('未能从视频中抽取到关键帧')
      return { probe, shots: plan.shots, frames }
    } finally {
      await this.removeScratchDir(workDir, input.jobKey)
    }
  }

  /** 镜头检测只用于挑选更有代表性的关键帧，失败时按一镜到底规划（首尾两帧加均匀补帧），不让分析失败 */
  private async detectCuts(
    workDir: string,
    inputFile: string,
    threshold: number,
    jobKey: string,
  ): Promise<number[]> {
    try {
      await runProcess(
        this.options.ffmpegPath,
        buildSceneDetectArgs({ inputFile, threshold, outputFile: SCENE_FILE }),
        {
          label: 'ffmpeg 检测镜头切换',
          cwd: workDir,
          timeoutMs: this.options.sceneTimeoutMs ?? SCENE_DETECT_TIMEOUT_MS,
          spawnProcess: this.deps.spawnProcess,
        },
      )
      const output = await readFile(join(workDir, SCENE_FILE), 'utf8').catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
        throw error
      })
      return parseSceneCuts(output)
    } catch (error) {
      this.logger.warn({
        msg: '镜头切换检测失败，按一镜到底规划关键帧',
        jobKey,
        reason: error instanceof Error ? error.message : String(error),
      })
      return []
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
