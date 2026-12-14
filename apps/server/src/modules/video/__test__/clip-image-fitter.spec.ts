/**
 * @file 镜头参考图比例适配测试
 * @description 验证宽高比超出 0.4～2.5 的配图补边成新图并按原图哈希缓存（重试不重复补边、哈希稳定）、范围内与无法识别的图片原样使用，以及补边命令参数；RUN_CLIP_RENDER_SMOKE=1 时用本地 ffmpeg 真实补边一张 JPEG。
 */
import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import { encodeSolidPng, readImageSize } from '@utils/image.util'
import { ClipImageFitter, planAspectPad } from '../clips/clip-image-fitter'
import type { ClipImageRef } from '../clips/clip-plan'
import { buildPadArgs, ImagePadder } from '../media/image-padder'
import { runProcess } from '../media/process.util'

const smokeIt = process.env.RUN_CLIP_RENDER_SMOKE === '1' ? it : it.skip

async function storeRef(
  storage: MockStorageAdapter,
  name: string,
  body: Buffer,
): Promise<ClipImageRef> {
  const key = `video-studio/generations/g/${name}.png`
  await storage.put({ key, body, contentType: 'image/png' })
  return { key, sha256: sha256(body), extension: 'png' }
}

describe('镜头参考图比例适配', () => {
  it('只在超出范围时给出补边尺寸，画布只增不减', () => {
    expect(planAspectPad({ width: 1920, height: 640 })).toEqual({ width: 1920, height: 800 })
    expect(planAspectPad({ width: 300, height: 1000 })).toEqual({ width: 418, height: 1000 })
    expect(planAspectPad({ width: 1000, height: 400 })).toBeNull()
    expect(planAspectPad({ width: 400, height: 1000 })).toBeNull()
    expect(planAspectPad({ width: 1024, height: 1024 })).toBeNull()
  })

  it('补边参数居中填白并保持输出格式', () => {
    expect(buildPadArgs({ extension: 'jpg', width: 1920, height: 800 })).toEqual([
      '-y',
      '-i',
      'input.jpg',
      '-vf',
      'pad=1920:800:(ow-iw)/2:(oh-ih)/2:color=white',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      'output.jpg',
    ])
    expect(buildPadArgs({ extension: 'png', width: 4, height: 2 }).at(-1)).toBe('output.png')
  })

  it('过宽的设定图补边后改用缓存新图，重试复用同一张；范围内与无法识别的图片原样使用', async () => {
    const storage = new MockStorageAdapter()
    const paddedBytes = encodeSolidPng(30, 14, [255, 255, 255])
    const pad = jest.fn().mockResolvedValue(paddedBytes)
    const fitter = new ClipImageFitter(storage, { pad } as never)
    const sheet = await storeRef(storage, 'sheet', encodeSolidPng(30, 10, [0, 0, 0]))
    const square = await storeRef(storage, 'square', encodeSolidPng(10, 10, [0, 0, 0]))
    const unknown = await storeRef(storage, 'unknown', Buffer.from('not-an-image'))

    const first = await fitter.fitAssets('gen-1', { sheet, references: [square, unknown] })
    expect(first.sheet).toEqual({
      key: `video-studio/clip-inputs/gen-1/${sheet.sha256}.png`,
      sha256: sha256(paddedBytes),
      extension: 'png',
    })
    expect(first.references).toEqual([square, unknown])
    expect(pad).toHaveBeenCalledWith(expect.objectContaining({ width: 30, height: 14 }))
    expect(await storage.get(first.sheet!.key)).toEqual(paddedBytes)

    const again = await fitter.fitAssets('gen-1', { sheet, references: [], firstFrame: square })
    expect(again.sheet).toEqual(first.sheet)
    expect(again.firstFrame).toEqual(square)
    expect(pad).toHaveBeenCalledTimes(1)
  })

  // 外部进程各自有 30 秒超时，整项测试需覆盖生成样图和补边两次启动。
  smokeIt(
    '本地 ffmpeg 把 3:1 的 JPEG 补边到 2.4:1',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'knowframe-pad-smoke-'))
      try {
        await runProcess(
          'ffmpeg',
          [
            '-v',
            'error',
            '-f',
            'lavfi',
            '-i',
            'color=c=red:s=300x100',
            '-frames:v',
            '1',
            'wide.jpg',
          ],
          { label: '冒烟图片', cwd: dir, timeoutMs: 30_000 },
        )
        const bytes = await readFile(join(dir, 'wide.jpg'))
        const size = readImageSize(bytes)
        expect(size).toEqual({ width: 300, height: 100 })
        const target = planAspectPad(size!)!
        const padded = await new ImagePadder({ ffmpegPath: 'ffmpeg' }).pad({
          bytes,
          extension: 'jpg',
          ...target,
        })
        expect(readImageSize(padded)).toEqual({ width: 300, height: 126 })
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    },
    60_000,
  )
})
