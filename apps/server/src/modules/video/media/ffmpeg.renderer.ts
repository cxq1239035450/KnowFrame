/**
 * @file ffmpeg 视频渲染器
 * @description VIDEO_RENDERER=ffmpeg 时使用：在每次渲染独立的临时目录中写入参考图片与字幕文本，调用本地 ffmpeg 生成“图片缓慢推近（或渐变背景）+ 分段字幕”的 mp4，读回字节后清理临时目录。
 */
import { randomUUID } from 'crypto'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import type { EngineInfo } from '@integrations/integration.types'
import { buildFfmpegRenderPlan, findCaptionFont } from './ffmpeg-plan'
import { runProcess, type SpawnProcess } from './process.util'
import type { RenderClipInput, RenderClipResult, VideoRenderer } from './video-renderer'

export const FFMPEG_RENDER_TIMEOUT_MS = 180_000

export interface FfmpegVideoRendererOptions {
  ffmpegPath: string
  /** 字幕字体；留空时自动查找系统中文字体 */
  fontFile?: string
  timeoutMs?: number
}

export interface FfmpegVideoRendererDeps {
  spawnProcess?: SpawnProcess
  fileExists?: (filePath: string) => boolean
  /** 临时目录的父目录，默认 os.tmpdir() */
  scratchRoot?: string
}

export class FfmpegVideoRenderer implements VideoRenderer {
  readonly engine: EngineInfo = { id: 'ffmpeg', label: '本地 ffmpeg（图片/渐变背景 + 字幕）' }
  private readonly logger = new Logger(FfmpegVideoRenderer.name)

  constructor(
    private readonly options: FfmpegVideoRendererOptions,
    private readonly deps: FfmpegVideoRendererDeps = {},
  ) {}

  async render(input: RenderClipInput): Promise<RenderClipResult> {
    const started = Date.now()
    const fontFile = findCaptionFont(this.options.fontFile, this.deps.fileExists)
    const safeKey = input.jobKey.replace(/[^A-Za-z0-9_-]/g, '')
    const workDir = join(
      this.deps.scratchRoot ?? tmpdir(),
      `knowframe-render-${safeKey}-${randomUUID()}`,
    )
    await mkdir(workDir, { recursive: true })
    try {
      let imagePath: string | undefined
      if (input.image) {
        imagePath = join(workDir, `input.${input.image.extension}`)
        await writeFile(imagePath, input.image.bytes)
      }
      const outputPath = join(workDir, 'output.mp4')
      const plan = buildFfmpegRenderPlan({
        imagePath,
        shots: input.shots,
        durationSec: input.durationSec,
        aspectRatio: input.aspectRatio,
        title: input.title,
        outputPath,
        fontFile,
      })
      for (const file of plan.textFiles) {
        await writeFile(join(workDir, file.name), file.content, 'utf8')
      }
      await runProcess(this.options.ffmpegPath, plan.args, {
        label: 'ffmpeg 渲染',
        cwd: workDir,
        timeoutMs: this.options.timeoutMs ?? FFMPEG_RENDER_TIMEOUT_MS,
        spawnProcess: this.deps.spawnProcess,
      })
      const video = await readFile(outputPath)
      return {
        video,
        contentType: 'video/mp4',
        width: plan.width,
        height: plan.height,
        engine: this.engine.id,
        durationMs: Date.now() - started,
      }
    } finally {
      await this.removeScratchDir(workDir, input.jobKey)
    }
  }

  /** 超时被结束的 ffmpeg 可能短暂占用文件，清理失败不应掩盖渲染本身的结果 */
  private async removeScratchDir(workDir: string, jobKey: string): Promise<void> {
    try {
      await rm(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
    } catch (error) {
      this.logger.warn({
        msg: '清理渲染临时目录失败',
        jobKey,
        workDir,
        reason: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
