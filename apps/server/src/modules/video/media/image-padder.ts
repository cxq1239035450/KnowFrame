/**
 * @file 图片补边器
 * @description 调用本地 ffmpeg 把图片居中补白边到指定尺寸，输出与输入相同的格式；每次在独立临时目录中处理，读回字节后清理。只负责补边，不决定是否需要补边。
 */
import { randomUUID } from 'crypto'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import type { ImageExtension } from '@integrations/integration.types'
import { runProcess, type SpawnProcess } from './process.util'

export const IMAGE_PAD_TIMEOUT_MS = 30_000

export interface ImagePadderOptions {
  ffmpegPath: string
  spawnProcess?: SpawnProcess
  /** 临时目录的父目录，默认 os.tmpdir() */
  scratchRoot?: string
}

export interface PadImageInput {
  bytes: Buffer
  extension: ImageExtension
  width: number
  height: number
}

/** 生成补边命令参数；JPEG 用高质量编码，避免补边后画质明显下降 */
export function buildPadArgs(input: Omit<PadImageInput, 'bytes'>): string[] {
  return [
    '-y',
    '-i',
    `input.${input.extension}`,
    '-vf',
    `pad=${input.width}:${input.height}:(ow-iw)/2:(oh-ih)/2:color=white`,
    '-frames:v',
    '1',
    ...(input.extension === 'jpg' ? ['-q:v', '2'] : []),
    `output.${input.extension}`,
  ]
}

export class ImagePadder {
  constructor(private readonly options: ImagePadderOptions) {}

  async pad(input: PadImageInput): Promise<Buffer> {
    const workDir = join(this.options.scratchRoot ?? tmpdir(), `knowframe-pad-${randomUUID()}`)
    await mkdir(workDir, { recursive: true })
    try {
      await writeFile(join(workDir, `input.${input.extension}`), input.bytes)
      await runProcess(this.options.ffmpegPath, buildPadArgs(input), {
        label: 'ffmpeg 图片补边',
        cwd: workDir,
        timeoutMs: IMAGE_PAD_TIMEOUT_MS,
        spawnProcess: this.options.spawnProcess,
      })
      return await readFile(join(workDir, `output.${input.extension}`))
    } finally {
      await rm(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(
        () => undefined,
      )
    }
  }
}
