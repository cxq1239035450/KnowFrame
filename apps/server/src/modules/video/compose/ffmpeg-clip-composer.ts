/**
 * @file ffmpeg 镜头合成器
 * @description VIDEO_GEN_PROVIDER 不是 mock 时使用：在每次合成独立的临时目录中写入镜头素材与字幕文本，按 compose-plan 调用本地 ffmpeg 拼接镜头、按开关烧录字幕（不烧录时不查找字体）并保留或静音原生声音，读回 mp4 字节后清理临时目录。开启声音时只探测快照声明有声的素材（ffprobe 确认确有音轨，缺失时用静音补齐并记录告警），静音快照的素材从不读取音轨。
 */
import { randomUUID } from 'crypto'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import type { EngineInfo } from '@integrations/integration.types'
import { findCaptionFont } from '../media/ffmpeg-plan'
import { runProcess, type SpawnProcess } from '../media/process.util'
import type { ClipComposeInput, ClipComposeResult, ClipComposer } from './clip-composer'
import { buildComposePlan, type ComposePlanClip, needsCaptionFont } from './compose-plan'

export const CLIP_COMPOSE_TIMEOUT_MS = 300_000
const PROBE_TIMEOUT_MS = 30_000

export interface FfmpegClipComposerOptions {
  ffmpegPath: string
  ffprobePath: string
  /** 字幕字体；留空时自动查找系统中文字体 */
  fontFile?: string
  timeoutMs?: number
}

export interface FfmpegClipComposerDeps {
  spawnProcess?: SpawnProcess
  fileExists?: (filePath: string) => boolean
  /** 临时目录的父目录，默认 os.tmpdir() */
  scratchRoot?: string
}

export class FfmpegClipComposer implements ClipComposer {
  readonly engine: EngineInfo = {
    id: 'ffmpeg-compose',
    label: '本地 ffmpeg 镜头合成（拼接 + 字幕 + 原生声音）',
  }
  private readonly logger = new Logger(FfmpegClipComposer.name)

  constructor(
    private readonly options: FfmpegClipComposerOptions,
    private readonly deps: FfmpegClipComposerDeps = {},
  ) {}

  async compose(input: ClipComposeInput): Promise<ClipComposeResult> {
    const started = Date.now()
    const fontFile = needsCaptionFont(input.captions ?? input.shots, input.burnCaptions)
      ? findCaptionFont(this.options.fontFile, this.deps.fileExists)
      : undefined
    const safeKey = input.jobKey.replace(/[^A-Za-z0-9_-]/g, '')
    const workDir = join(
      this.deps.scratchRoot ?? tmpdir(),
      `knowframe-compose-${safeKey}-${randomUUID()}`,
    )
    await mkdir(workDir, { recursive: true })
    try {
      const clips: ComposePlanClip[] = []
      for (const [index, clip] of input.clips.entries()) {
        const path = join(workDir, `clip-${index}.mp4`)
        await writeFile(path, clip.video)
        const hasAudio = input.audio && clip.hasAudio && (await this.probeAudio(path, input, index))
        clips.push({ path, shotIndex: clip.shotIndex, hasAudio })
      }
      const outputPath = join(workDir, 'output.mp4')
      const plan = buildComposePlan({
        clips,
        shots: input.shots,
        captions: input.captions,
        durationSec: input.durationSec,
        aspectRatio: input.aspectRatio,
        audio: input.audio,
        burnCaptions: input.burnCaptions,
        outputPath,
        fontFile,
      })
      for (const file of plan.textFiles) {
        await writeFile(join(workDir, file.name), file.content, 'utf8')
      }
      await runProcess(this.options.ffmpegPath, plan.args, {
        label: 'ffmpeg 镜头合成',
        cwd: workDir,
        timeoutMs: this.options.timeoutMs ?? CLIP_COMPOSE_TIMEOUT_MS,
        spawnProcess: this.deps.spawnProcess,
      })
      return {
        video: await readFile(outputPath),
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

  /** 快照声明有声但文件没有音轨时 ffmpeg 会直接失败，先确认音轨存在，缺失时降级为静音 */
  private async probeAudio(path: string, input: ClipComposeInput, index: number): Promise<boolean> {
    const { stdout } = await runProcess(
      this.options.ffprobePath,
      [
        '-v',
        'error',
        '-select_streams',
        'a',
        '-show_entries',
        'stream=index',
        '-of',
        'csv=p=0',
        path,
      ],
      {
        label: 'ffprobe 检查镜头音轨',
        timeoutMs: PROBE_TIMEOUT_MS,
        spawnProcess: this.deps.spawnProcess,
      },
    )
    const found = stdout.trim().length > 0
    if (!found) {
      this.logger.warn({
        msg: '镜头素材声明有声但没有音轨，合成时以静音补齐',
        jobKey: input.jobKey,
        clipIndex: index,
      })
    }
    return found
  }

  /** 超时被结束的 ffmpeg 可能短暂占用文件，清理失败不应掩盖合成本身的结果 */
  private async removeScratchDir(workDir: string, jobKey: string): Promise<void> {
    try {
      await rm(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
    } catch (error) {
      this.logger.warn({
        msg: '清理镜头合成临时目录失败',
        jobKey,
        workDir,
        reason: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
