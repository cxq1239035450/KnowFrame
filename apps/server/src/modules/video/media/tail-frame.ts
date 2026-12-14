/**
 * @file 片段衔接画面提取
 * @description 按不可变上游版本与时间轴截点缓存实际可见的最后一帧，供后段首次提交使用。优先截取截点附近的末帧，供应商视频实际时长略短于目标截点时回退提取该片段有效末帧；抽帧失败时不降级为无引导生成。
 */
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readImageSize, sniffImage } from '@utils/image.util'
import { BusinessException } from '@exceptions/business.exception'
import { runProcess } from './process.util'

export function tailFrameKey(generationId: string, id: string, ms: number): string {
  return `video-studio/clip-tails/${generationId}/${id}-${ms}.png`
}

async function runFrameExtract(cwd: string, ffmpeg: string, filter: string): Promise<void> {
  await runProcess(
    ffmpeg,
    [
      '-hide_banner',
      '-v',
      'error',
      '-y',
      '-i',
      'source.mp4',
      '-an',
      '-vf',
      filter,
      '-fps_mode',
      'passthrough',
      '-update',
      '1',
      'frame.png',
    ],
    { cwd, label: '提取前段末帧', timeoutMs: 60000 },
  )
}

export async function extractTailFrame(video: Buffer, ms: number, ffmpeg: string): Promise<Buffer> {
  const cwd = await mkdtemp(join(tmpdir(), 'knowframe-tail-'))
  try {
    await writeFile(join(cwd, 'source.mp4'), video)
    const endSec = Math.max(0.05, ms / 1000)
    const framePath = join(cwd, 'frame.png')
    // 优先只写出截点前 1.2 秒内的帧以减少磁盘覆盖；若上游生成视频比目标截点短超过 1.2 秒，回退扫描至截点前的实际末帧。
    await runFrameExtract(
      cwd,
      ffmpeg,
      `trim=end=${endSec},select=gte(t\\,${Math.max(0, endSec - 1.2)})`,
    )
    if (!existsSync(framePath)) {
      await runFrameExtract(cwd, ffmpeg, `trim=end=${endSec}`)
    }
    const frame = await readFile(framePath)
    if (sniffImage(frame)?.extension !== 'png' || !readImageSize(frame))
      throw BusinessException.invalidState('末帧图片无效')
    return frame
  } catch {
    throw BusinessException.invalidState(
      '无法提取上段末帧，请检查素材时长和 FFmpeg。后段尚未提交。',
    )
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
