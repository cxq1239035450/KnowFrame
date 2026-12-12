/**
 * @file ffmpeg 视频渲染器
 * @description VIDEO_RENDERER=ffmpeg 时使用：在每次渲染独立的临时目录中写入参考图片与字幕文本，调用本地 ffmpeg 合成生成片段（逐镜头或整段；没有片段时用轮流分配给各镜头的画面图片、参考图片或背景）与分段字幕的 mp4，读回字节后清理临时目录。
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
      const clipPaths: { path: string; shotIndex: number }[] = []
      for (const [index, clip] of (input.clips ?? []).entries()) {
        const path = join(workDir, `clip-${index}.mp4`)
        await writeFile(path, clip.video)
        clipPaths.push({ path, shotIndex: clip.shotIndex })
      }
      const shotImagePaths = clipPaths.length ? [] : await this.writeShotImages(workDir, input)
      const outputPath = join(workDir, 'output.mp4')
      const plan = buildFfmpegRenderPlan({
        imagePath,
        clipPaths,
        shotImagePaths,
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

  /** 每张图片只写一次，第 i 个镜头使用第 i % n 张 */
  private async writeShotImages(workDir: string, input: RenderClipInput): Promise<string[]> {
    const images = input.shotImages ?? []
    if (!images.length) return []
    const paths: string[] = []
    for (const [index, image] of images.entries()) {
      const path = join(workDir, `shot-image-${index}.${image.extension}`)
      await writeFile(path, image.bytes)
      paths.push(path)
    }
    return input.shots.map((_, index) => paths[index % paths.length] as string)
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
