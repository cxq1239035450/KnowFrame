/**
 * @file Remotion 视频渲染器
 * @description VIDEO_RENDERER=remotion 时使用：在 Remotion 项目的 jobs/<jobKey> 目录写入 brief、入口文件、镜头图片与生成片段，有生成片段时写入固定合成模板，否则经 AgentPort 让 Agent 编写 Video.tsx，再调用 Remotion CLI 渲染并用 ffprobe 校验尺寸与时长；首次渲染失败时带报错让 Agent 修复一次。同一进程内的渲染串行执行，任务目录保留用于排错。
 */
import { randomUUID } from 'crypto'
import { existsSync } from 'fs'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { join, resolve } from 'path'
import { Logger } from '@nestjs/common'
import { z } from 'zod'
import type { AgentPort } from '@integrations/agent/agent.port'
import type { EngineInfo } from '@integrations/integration.types'
import { OUTPUT_TAIL_LIMIT, ProcessError, runProcess, type SpawnProcess } from './process.util'
import {
  REMOTION_COMPOSITION_ID,
  REPAIR_ERROR_LIMIT,
  buildAuthoringPrompt,
  buildRemotionBrief,
  buildServerOwnedFiles,
  clipFileName,
  shotImageFiles,
  type RemotionBrief,
} from './remotion-brief'
import { VideoRenderError } from './video-render.error'
import { buildClipComposition } from './remotion-clips'
import type { RenderClipInput, RenderClipResult, VideoRenderer } from './video-renderer'

const DURATION_TOLERANCE_SEC = 0.25
const FFPROBE_TIMEOUT_MS = 30_000
const VIDEO_EXPORT_RE = /export\s+(const|function)\s+Video\b/
const PROJECT_HINT = 'tools/remotion-video'

export interface RemotionVideoRendererOptions {
  /** Remotion 项目根目录（绝对路径） */
  projectDir: string
  licenseKey: string
  ffprobePath: string
  authorTimeoutMs: number
  renderTimeoutMs: number
}

export interface RemotionVideoRendererDeps {
  spawnProcess?: SpawnProcess
}

const FfprobeOutputSchema = z.object({
  streams: z
    .array(
      z.looseObject({
        width: z.union([z.number(), z.string()]).optional(),
        height: z.union([z.number(), z.string()]).optional(),
      }),
    )
    .default([]),
  format: z.looseObject({ duration: z.union([z.number(), z.string()]).optional() }).optional(),
})

/**
 * Remotion 渲染会占满 CPU 并拉起无头浏览器，同一进程内并发渲染只会互相拖慢甚至超时，
 * 所以所有实例共用一条串行队列；前一个任务失败不影响后续任务。
 */
let renderQueue: Promise<void> = Promise.resolve()

function enqueueRender<T>(task: () => Promise<T>): Promise<T> {
  const next = renderQueue.then(task, task)
  renderQueue = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

function preflightRemotionProject(projectDir: string): { cliJsPath: string } {
  const packageJsonPath = join(projectDir, 'package.json')
  const cliJsPath = join(projectDir, 'node_modules', '@remotion', 'cli', 'remotion-cli.js')
  const skillMdPath = join(projectDir, '.agents', 'skills', 'remotion-best-practices', 'SKILL.md')
  if (!existsSync(packageJsonPath)) {
    throw new VideoRenderError(
      `Remotion 项目未初始化（缺少 ${packageJsonPath}）。请确认 ${PROJECT_HINT} 目录存在（或检查 REMOTION_PROJECT_DIR）并执行：cd ${PROJECT_HINT}; npm i`,
    )
  }
  if (!existsSync(cliJsPath)) {
    throw new VideoRenderError(
      `Remotion CLI 依赖未安装（缺少 ${cliJsPath}）。请执行：cd ${PROJECT_HINT}; npm i`,
    )
  }
  if (!existsSync(skillMdPath)) {
    throw new VideoRenderError(
      `Remotion 技能未安装（缺少 ${skillMdPath}）。请执行：cd ${PROJECT_HINT}; npx remotion skills add`,
    )
  }
  return { cliJsPath }
}

function errorDetail(error: unknown, limit: number): string {
  if (error instanceof ProcessError && error.outputTail) return error.outputTail.slice(-limit)
  if (error instanceof Error) return error.message.slice(-limit)
  return String(error).slice(-limit)
}

/** 取消和超时不是代码问题，让 Agent 修复没有意义 */
function isAbortLike(error: unknown): boolean {
  return error instanceof ProcessError && (error.cancelled || error.timedOut)
}

function formatDim(value: number | string | undefined): string {
  return value === undefined ? '未知' : String(value)
}

export function checkProbeResult(raw: unknown, brief: RemotionBrief): void {
  const parsed = FfprobeOutputSchema.safeParse(raw)
  if (!parsed.success) throw new VideoRenderError('ffprobe 输出格式无法识别')
  const probe = parsed.data
  const videoStream = probe.streams.find(
    stream => Number.isFinite(Number(stream.width)) && Number.isFinite(Number(stream.height)),
  )
  if (Number(videoStream?.width) !== brief.width || Number(videoStream?.height) !== brief.height) {
    throw new VideoRenderError(
      `输出视频尺寸不符：期望 ${brief.width}x${brief.height}，实际 ${formatDim(videoStream?.width)}x${formatDim(videoStream?.height)}`,
    )
  }
  const actualDuration = Number(probe.format?.duration)
  if (
    !Number.isFinite(actualDuration) ||
    Math.abs(actualDuration - brief.durationSec) > DURATION_TOLERANCE_SEC + 1e-9
  ) {
    const actual = Number.isFinite(actualDuration) ? `${actualDuration.toFixed(3)}s` : '未知'
    throw new VideoRenderError(
      `输出视频时长不符：期望 ${brief.durationSec}s（误差 ≤${DURATION_TOLERANCE_SEC}s），实际 ${actual}`,
    )
  }
}

export class RemotionVideoRenderer implements VideoRenderer {
  readonly engine: EngineInfo = { id: 'remotion', label: 'Remotion（Agent 编写画面代码）' }
  private readonly logger = new Logger(RemotionVideoRenderer.name)

  constructor(
    private readonly options: RemotionVideoRendererOptions,
    private readonly agent: AgentPort,
    private readonly deps: RemotionVideoRendererDeps = {},
  ) {}

  render(input: RenderClipInput): Promise<RenderClipResult> {
    return enqueueRender(() => this.renderNow(input))
  }

  private async renderNow(input: RenderClipInput): Promise<RenderClipResult> {
    const started = Date.now()
    const projectDir = resolve(this.options.projectDir)
    const { cliJsPath } = preflightRemotionProject(projectDir)
    const brief = buildRemotionBrief(input)

    const jobId = input.jobKey.replace(/[^A-Za-z0-9_-]/g, '') || randomUUID()
    const jobDirRel = `jobs/${jobId}`
    const jobDir = join(projectDir, 'jobs', jobId)
    const publicDir = join(jobDir, 'public')
    const outputPath = join(jobDir, 'out.mp4')
    // 不清空任务目录：同一 jobKey 重复执行时 Agent 会复用上一次运行，已写好的 Video.tsx 需要保留
    await mkdir(publicDir, { recursive: true })
    await rm(outputPath, { force: true })
    if (input.image && brief.image) {
      await writeFile(join(publicDir, brief.image), input.image.bytes)
    }
    const imageFiles = shotImageFiles(input)
    for (const [index, image] of (input.shotImages ?? []).entries()) {
      await writeFile(join(publicDir, imageFiles[index] as string), image.bytes)
    }
    for (const clip of input.clips ?? []) {
      await writeFile(join(publicDir, clipFileName(clip.shotIndex)), clip.video)
    }
    await this.writeServerOwnedFiles(jobDir, brief)

    const author = async (round: number, repairError?: string): Promise<void> => {
      if (brief.clips?.length) {
        await writeFile(join(jobDir, 'Video.tsx'), buildClipComposition(brief), 'utf8')
        return
      }
      this.logger.log({ msg: 'Agent 编写 Remotion 画面代码', jobKey: input.jobKey, round })
      const targetFile = join(jobDir, 'Video.tsx')
      await this.agent.authorVideoComposition({
        idempotencyKey: `${input.jobKey}-author-${round}`,
        prompt: buildAuthoringPrompt({ jobDirRel, brief, repairError }),
        workspaceDir: projectDir,
        targetFile,
        timeoutMs: this.options.authorTimeoutMs,
      })
      if (!existsSync(targetFile)) {
        throw new VideoRenderError(`Agent 未生成 ${jobDirRel}/Video.tsx`)
      }
      const source = await readFile(targetFile, 'utf8')
      if (!VIDEO_EXPORT_RE.test(source)) {
        throw new VideoRenderError(
          `${jobDirRel}/Video.tsx 缺少有效的 Video 导出（需 export const Video 或 export function Video）`,
        )
      }
      await this.writeServerOwnedFiles(jobDir, brief)
    }

    const renderArgs = [
      cliJsPath,
      'render',
      `${jobDirRel}/index.ts`,
      REMOTION_COMPOSITION_ID,
      outputPath,
      `--public-dir=${jobDirRel}/public`,
      `--license-key=${this.options.licenseKey}`,
      '--log=error',
    ]
    const executeRender = async (): Promise<void> => {
      await runProcess(process.execPath, renderArgs, {
        label: 'Remotion 渲染',
        cwd: projectDir,
        timeoutMs: this.options.renderTimeoutMs,
        spawnProcess: this.deps.spawnProcess,
      })
    }

    try {
      await author(1)
      try {
        await executeRender()
      } catch (firstError) {
        if (brief.clips?.length || isAbortLike(firstError)) throw firstError
        this.logger.warn({ msg: 'Remotion 首次渲染失败，交给 Agent 修复', jobKey: input.jobKey })
        await author(2, errorDetail(firstError, REPAIR_ERROR_LIMIT))
        try {
          await executeRender()
        } catch (secondError) {
          if (isAbortLike(secondError)) throw secondError
          throw new VideoRenderError(
            `Remotion 渲染修复后仍失败：${errorDetail(secondError, OUTPUT_TAIL_LIMIT)}`,
          )
        }
      }

      await this.verifyRenderedVideo(outputPath, brief, projectDir)
      const video = await readFile(outputPath)
      return {
        video,
        contentType: 'video/mp4',
        width: brief.width,
        height: brief.height,
        engine: this.engine.id,
        durationMs: Date.now() - started,
      }
    } finally {
      await rm(outputPath, { force: true, maxRetries: 3, retryDelay: 200 }).catch(
        (error: unknown) => {
          this.logger.warn({
            msg: '删除 Remotion 渲染输出失败',
            jobKey: input.jobKey,
            reason: error instanceof Error ? error.message : String(error),
          })
        },
      )
    }
  }

  private async writeServerOwnedFiles(jobDir: string, brief: RemotionBrief): Promise<void> {
    for (const file of buildServerOwnedFiles(brief)) {
      await writeFile(join(jobDir, file.name), file.content, 'utf8')
    }
  }

  private async verifyRenderedVideo(
    outputPath: string,
    brief: RemotionBrief,
    cwd: string,
  ): Promise<void> {
    const { stdout } = await runProcess(
      this.options.ffprobePath,
      [
        '-v',
        'error',
        '-show_entries',
        'stream=width,height:format=duration',
        '-of',
        'json',
        outputPath,
      ],
      {
        label: 'ffprobe 校验',
        cwd,
        timeoutMs: FFPROBE_TIMEOUT_MS,
        spawnProcess: this.deps.spawnProcess,
      },
    )
    let raw: unknown
    try {
      raw = JSON.parse(stdout)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new VideoRenderError(`ffprobe 输出不是有效 JSON：${reason}`)
    }
    checkProbeResult(raw, brief)
  }
}
