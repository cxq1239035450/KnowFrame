/**
 * @file ffmpeg 镜头合成器
 * @description 启动时回收过期且所属进程已退出的尝试目录。在每次合成独立的临时目录中写入镜头素材与字幕文本，按 compose-plan 调用本地 ffmpeg 拼接镜头、按开关烧录字幕和片头、混合配乐（自动生成，或把素材库背景音乐流式写入临时目录后循环铺满；读取失败时改用自动生成并记录告警）与定时旁白并保留或静音原生声音，交给调用者流式登记或读回 mp4 字节后清理临时目录。开启声音时只探测快照声明有声的素材（ffprobe 确认确有音轨，缺失时用静音补齐并记录告警），静音快照的素材从不读取音轨。
 */
import { createWriteStream } from 'fs'
import { pipeline } from 'stream/promises'
import { randomUUID } from 'crypto'
import { mkdir, readFile, readdir, lstat, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import type { TtsPort } from '@integrations/tts/tts.port'
import { finishVideo } from './finish-video'
import { writeSpeech } from './local-soundtrack'
import type { EngineInfo } from '@integrations/integration.types'
import { findCaptionFont } from '../media/ffmpeg-plan'
import { runProcess, type SpawnProcess } from '../media/process.util'
import type {
  ClipComposeInput,
  ClipComposeResult,
  ClipComposer,
  FileComposition,
} from './clip-composer'
import { composeBatches } from './compose-batches'
import { type ComposePlanClip, needsCaptionFont } from './compose-plan'

export const CLIP_COMPOSE_TIMEOUT_MS = 300_000
const PROBE_TIMEOUT_MS = 30_000
const SCRATCH_RETENTION_MS = 24 * 60 * 60 * 1000
const ATTEMPT_NAME =
  /^attempt-([1-9]\d*)-[a-zA-Z0-9_-]*-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

function ownerExited(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'ESRCH'
  }
}

export interface FfmpegClipComposerOptions {
  tts?: TtsPort
  ffmpegPath: string
  ffprobePath: string
  /** 字幕字体；留空时自动查找系统中文字体 */
  fontFile?: string
  batchSize?: number
  timeoutMs?: number
}

export interface FfmpegClipComposerDeps {
  spawnProcess?: SpawnProcess
  fileExists?: (filePath: string) => boolean
  /** 临时目录的父目录，默认 os.tmpdir() */
  scratchRoot?: string
}

export class FfmpegClipComposer implements ClipComposer {
  get narrationAvailable(): boolean {
    return !!this.options.tts?.synthesizeCues && process.platform === 'win32'
  }
  readonly engine: EngineInfo = {
    id: 'ffmpeg-compose',
    label: '本地 ffmpeg 镜头合成（拼接 + 字幕 + 原生声音）',
  }
  private readonly logger = new Logger(FfmpegClipComposer.name)

  constructor(
    private readonly options: FfmpegClipComposerOptions,
    private readonly deps: FfmpegClipComposerDeps = {},
  ) {}

  private get scratchRoot(): string {
    return this.deps.scratchRoot ?? join(tmpdir(), 'knowframe-clip-compose')
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.scratchRoot, { recursive: true })
    for (const entry of await readdir(this.scratchRoot, { withFileTypes: true })) {
      const match = ATTEMPT_NAME.exec(entry.name)
      if (!entry.isDirectory() || !match || !ownerExited(Number(match[1]))) continue
      const path = join(this.scratchRoot, entry.name)
      try {
        const info = await lstat(path)
        if (info.isDirectory() && Date.now() - info.mtimeMs > SCRATCH_RETENTION_MS)
          await this.removeScratchDir(path, entry.name)
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
      }
    }
  }

  async compose(input: ClipComposeInput): Promise<ClipComposeResult> {
    return this.composeFile(input, async ({ filePath, ...details }) => ({
      ...details,
      video: await readFile(filePath),
    }))
  }

  async composeFile<T>(
    input: ClipComposeInput,
    consume: (file: FileComposition) => Promise<T>,
  ): Promise<T> {
    const started = Date.now()
    const fontFile =
      input.finish?.titleCard || needsCaptionFont(input.captions ?? input.shots, input.burnCaptions)
        ? findCaptionFont(this.options.fontFile, this.deps.fileExists)
        : undefined
    const safeKey = input.jobKey.replace(/[^A-Za-z0-9_-]/g, '')
    const workDir = join(this.scratchRoot, `attempt-${process.pid}-${safeKey}-${randomUUID()}`)
    await mkdir(workDir, { recursive: true })
    try {
      // 启用旁白时先在视频重编码前完成配音与时窗校验，文案超长时立即失败返回，免去空耗数分钟视频编码
      if (input.finish?.narration) {
        await writeSpeech(join(workDir, 'voice.pcm'), input, this.options.tts)
      }
      const clips: ComposePlanClip[] = []
      for (const [index, clip] of input.clips.entries()) {
        const path = join(workDir, `clip-${index}.mp4`)
        if (typeof clip.video === 'function')
          await pipeline(await clip.video(), createWriteStream(path))
        else await writeFile(path, clip.video)
        const hasAudio = input.audio && clip.hasAudio && (await this.probeAudio(path, input, index))
        clips.push({ path, shotIndex: clip.shotIndex, shotEndIndex: clip.shotEndIndex, hasAudio })
      }
      const outputPath = join(workDir, 'output.mp4')
      const batches = composeBatches(
        {
          clips,
          shots: input.shots,
          captions: input.captions,
          captionPosition: input.captionPosition,
          durationSec: input.durationSec,
          aspectRatio: input.aspectRatio,
          audio: input.audio,
          burnCaptions: input.burnCaptions,
          ...(input.finish?.titleCard && {
            titleCard: {
              title: input.title?.trim() || '视频',
              totalDurationSec: input.durationSec,
            },
          }),
          outputPath,
          fontFile,
        },
        this.options.batchSize,
      )
      const run = async (args: string[], seconds: number): Promise<void> => {
        await runProcess(this.options.ffmpegPath, args, {
          label: 'ffmpeg 镜头合成',
          cwd: workDir,
          timeoutMs:
            this.options.timeoutMs ?? Math.max(CLIP_COMPOSE_TIMEOUT_MS, Math.ceil(seconds * 3000)),
          spawnProcess: this.deps.spawnProcess,
        })
      }
      for (const { plan, seconds } of batches) {
        for (const file of plan.textFiles)
          await writeFile(join(workDir, file.name), file.content, 'utf8')
        const filter = plan.args.indexOf('-filter_complex')
        if (filter >= 0 && plan.args.join(' ').length > 16000) {
          await writeFile(join(workDir, 'filters.txt'), plan.args[filter + 1]!)
          plan.args.splice(filter, 2, '-filter_complex_script', 'filters.txt')
        }
        await run(plan.args, seconds)
      }
      if (batches.length > 1) {
        const manifest = batches
          .map(({ seconds }, i) => 'file part-' + i + '.mov\nduration ' + seconds.toFixed(6))
          .join('\n')
        await writeFile(join(workDir, 'parts.txt'), manifest)
        await run(
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-f',
            'concat',
            '-safe',
            '1',
            '-i',
            'parts.txt',
            '-c:v',
            'copy',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-t',
            String(input.durationSec),
            '-movflags',
            '+faststart',
            outputPath,
          ],
          input.durationSec,
        )
      }
      const plan = batches[0]!.plan
      // 片头已在首轮视频合成中一并烧录，finishVideo 仅以 -c:v copy 混入旁白或配乐，不再对全片二次重编码
      const audioOnlyInput: ClipComposeInput = input.finish?.titleCard
        ? { ...input, finish: { ...input.finish, titleCard: false } }
        : input
      const musicFile = input.finish?.music ? await this.writeMusicTrack(input, workDir) : undefined
      return await consume({
        filePath: await finishVideo(
          audioOnlyInput,
          workDir,
          plan,
          fontFile,
          this.options.tts,
          run,
          {
            musicFile,
            clipAudio: input.audio && clips.some(clip => clip.hasAudio),
          },
        ),
        contentType: 'video/mp4',
        width: plan.width,
        height: plan.height,
        engine: this.engine.id,
        durationMs: Date.now() - started,
      })
    } finally {
      await this.removeScratchDir(workDir, input.jobKey)
    }
  }

  /** 配乐只是包装，素材库文件读取失败时不让整次合成失败，改用自动生成的配乐 */
  private async writeMusicTrack(
    input: ClipComposeInput,
    workDir: string,
  ): Promise<string | undefined> {
    const track = input.musicTrack
    if (!track) return undefined
    const name = `music.${track.extension.replace(/[^a-z0-9]/gi, '') || 'bin'}`
    try {
      const stream = await track.open()
      if (stream) {
        await pipeline(stream, createWriteStream(join(workDir, name)))
        return name
      }
    } catch (error) {
      this.logger.warn({
        msg: '素材库配乐读取失败，改用自动生成的配乐',
        jobKey: input.jobKey,
        assetId: track.assetId,
        reason: error instanceof Error ? error.message : String(error),
      })
      return undefined
    }
    this.logger.warn({
      msg: '素材库配乐文件不存在，改用自动生成的配乐',
      jobKey: input.jobKey,
      assetId: track.assetId,
    })
    return undefined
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
