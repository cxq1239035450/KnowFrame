/**
 * @file ffmpeg 渲染器测试
 * @description 验证字幕折行、ffmpeg 参数计划、字体查找，以及 FfmpegVideoRenderer 的临时目录管理、镜头图片写出（缓推硬切）与整段片段铺满裁切；真实 ffmpeg 冒烟测试需设置 RUN_FFMPEG_SMOKE=1 才运行。
 */
import { spawnSync } from 'child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { VideoAspectRatio, type VideoShot, WHOLE_VIDEO_SHOT_INDEX } from '@knowframe/shared'
import { FfmpegVideoRenderer } from '../media/ffmpeg.renderer'
import {
  FFMPEG_WATERMARK,
  buildFfmpegRenderPlan,
  findCaptionFont,
  wrapCaption,
} from '../media/ffmpeg-plan'
import type { RenderClipInput } from '../media/video-renderer'
import { createFakeSpawn } from './media-fake-spawn'

const measure = (line: string): number =>
  [...line].reduce((sum, ch) => sum + (ch.charCodeAt(0) <= 0xff ? 0.55 : 1), 0)

const shots: VideoShot[] = [
  { startSec: 0, endSec: 2.5, visual: '', caption: '第一句' },
  { startSec: 2.5, endSec: 6, visual: '', caption: '第二句' },
]

describe('wrapCaption', () => {
  it('中日韩文字逐字换行', () => {
    expect(wrapCaption('一二三四五六七', 3)).toBe('一二三\n四五六\n七')
  })

  it('英文按单词换行，行首行尾没有空格', () => {
    const en = wrapCaption('  Build great short videos fast  ', 8)
    expect(en).toBe('Build great\nshort videos\nfast')
    for (const line of en.split('\n')) {
      expect(line).toBe(line.trim())
      expect(measure(line)).toBeLessThanOrEqual(8 + 1e-9)
    }
  })

  it('超长单词按字符硬切', () => {
    expect(wrapCaption('supercalifragilistic', 5)).toBe('supercali\nfragilist\nic')
  })

  it('超过 3 行时截断并以省略号结尾', () => {
    const cjk = wrapCaption('一二三四五六七八九十', 3)
    expect(cjk).toBe('一二三\n四五六\n七八…')
    const en = wrapCaption('Hello world from Mastra video studio today', 6).split('\n')
    expect(en).toHaveLength(3)
    expect(en[2]?.endsWith('…')).toBe(true)
    for (const line of en) expect(measure(line)).toBeLessThanOrEqual(6 + 1e-9)
  })

  it('中英混排时保留英文单词完整', () => {
    expect(wrapCaption('全新Mastra引擎', 4)).toBe('全新\nMastra\n引擎')
    expect(wrapCaption('全新 Mastra AI 体验', 6)).toBe('全新 Mastra\nAI 体验')
  })
})

describe('buildFfmpegRenderPlan', () => {
  it('有参考图时以图片为输入，按分段设置字幕显示时间，输出路径为最后一个参数', () => {
    const plan = buildFfmpegRenderPlan({
      imagePath: 'D:/in/a.png',
      shots,
      durationSec: 6,
      aspectRatio: VideoAspectRatio.PORTRAIT,
      title: '标题',
      outputPath: 'D:/out/a.mp4',
      fontFile: 'C:/Windows/Fonts/msyh.ttc',
    })
    const graph = plan.args[plan.args.indexOf('-filter_complex') + 1] ?? ''
    expect(plan.args).toContain('D:/in/a.png')
    expect(graph).toContain("zoompan=z='1+0.12*on/180'")
    expect(graph).toContain("enable='gte(t\\,0)*lt(t\\,2.5)'")
    expect(graph).toContain("enable='gte(t\\,2.5)*lte(t\\,6)'")
    expect(graph).toContain("fontfile='C\\:/Windows/Fonts/msyh.ttc'")
    expect(graph).toContain('textfile=text-0.txt')
    expect(graph.match(/expansion=none/g)).toHaveLength(3)
    expect(plan.textFiles.map(file => file.content)).toEqual(['第一句', '第二句', FFMPEG_WATERMARK])
    expect(plan.args.at(-1)).toBe('D:/out/a.mp4')
    expect(plan).toMatchObject({ width: 720, height: 1280 })
  })

  it('没有参考图时使用 lavfi 渐变背景并绘制标题', () => {
    const plan = buildFfmpegRenderPlan({
      shots,
      durationSec: 6,
      aspectRatio: VideoAspectRatio.LANDSCAPE,
      title: '标题',
      outputPath: 'o.mp4',
      fontFile: 'f.ttf',
    })
    expect(plan.args.some(arg => arg.startsWith('gradients=s=1280x720'))).toBe(true)
    expect(plan.textFiles[0]?.content).toBe('标题')
    expect(plan.textFiles.at(-1)?.content).toBe('KnowFrame · ffmpeg')
    expect(plan.args.at(-1)).toBe('o.mp4')
  })

  it('跳过没有字幕的分段', () => {
    const plan = buildFfmpegRenderPlan({
      shots: [{ startSec: 0, endSec: 3, visual: 'v', caption: '' }],
      durationSec: 3,
      aspectRatio: VideoAspectRatio.SQUARE,
      outputPath: 'o.mp4',
      fontFile: 'f.ttf',
    })
    expect(plan.textFiles).toHaveLength(1)
    expect(plan).toMatchObject({ width: 720, height: 720 })
  })

  it('每个镜头使用各自的画面图片：逐个缓推后硬切拼接，不绘制标题', () => {
    const plan = buildFfmpegRenderPlan({
      shotImagePaths: ['D:/v/view-front.png', 'D:/v/view-side.png'],
      shots,
      durationSec: 6,
      aspectRatio: VideoAspectRatio.PORTRAIT,
      title: '标题',
      outputPath: 'o.mp4',
      fontFile: 'f.ttf',
    })
    const graph = plan.args[plan.args.indexOf('-filter_complex') + 1] ?? ''
    expect(plan.args.filter(arg => arg.startsWith('D:/v/'))).toEqual([
      'D:/v/view-front.png',
      'D:/v/view-side.png',
    ])
    expect(graph).toContain('[s0][s1]concat=n=2:v=1:a=0')
    expect(graph).toContain('color=white')
    expect(graph).toContain("zoompan=z='1+0.08*on/75'")
    expect(graph).toContain('trim=end_frame=105')
    expect(plan.args[plan.args.indexOf('-map', plan.args.indexOf('[v]')) + 1]).toBe('2:a')
    expect(plan.textFiles.map(file => file.content)).toEqual(['第一句', '第二句', FFMPEG_WATERMARK])
  })

  it('镜头图片数量与脚本不符时报错', () => {
    expect(() =>
      buildFfmpegRenderPlan({
        shotImagePaths: ['a.png'],
        shots,
        durationSec: 6,
        aspectRatio: VideoAspectRatio.PORTRAIT,
        outputPath: 'o.mp4',
        fontFile: 'f.ttf',
      }),
    ).toThrow('镜头图片数量与脚本不符')
  })
})

describe('findCaptionFont', () => {
  it('优先使用配置的字体，不存在时报错', () => {
    expect(findCaptionFont('D:/fonts/a.ttf', () => true)).toBe('D:/fonts/a.ttf')
    expect(() => findCaptionFont('D:/fonts/a.ttf', () => false)).toThrow('VIDEO_FONT_FILE 不存在')
  })

  it('未配置时查找系统字体，找不到时报错', () => {
    expect(findCaptionFont(undefined, p => p.endsWith('simhei.ttf'))).toBe(
      'C:/Windows/Fonts/simhei.ttf',
    )
    expect(() => findCaptionFont(undefined, () => false)).toThrow('VIDEO_FONT_FILE')
  })
})

describe('FfmpegVideoRenderer', () => {
  let scratchRoot: string

  beforeEach(async () => {
    scratchRoot = await mkdtemp(join(tmpdir(), 'knowframe-ffmpeg-test-'))
  })

  afterEach(async () => {
    await rm(scratchRoot, { recursive: true, force: true })
  })

  const input: RenderClipInput = {
    jobKey: 'gen-1-render-1',
    title: '标题',
    durationSec: 6,
    aspectRatio: VideoAspectRatio.PORTRAIT,
    shots,
    videoPrompt: 'prompt',
    image: { bytes: Buffer.from([1, 2, 3]), extension: 'png' },
  }

  it('写入图片与字幕文件，读回成片后清理临时目录', async () => {
    const seen: { files: string[]; image: Buffer | null } = { files: [], image: null }
    const fake = createFakeSpawn(async call => {
      const cwd = String(call.options.cwd)
      seen.files = (await readdir(cwd)).sort()
      seen.image = await readFile(join(cwd, 'input.png'))
      await writeFile(call.args.at(-1) ?? '', Buffer.from('mp4-bytes'))
      return { exitCode: 0 }
    })
    const renderer = new FfmpegVideoRenderer(
      { ffmpegPath: 'ffmpeg-test', fontFile: 'f.ttf' },
      { spawnProcess: fake.spawnProcess, fileExists: () => true, scratchRoot },
    )

    const result = await renderer.render(input)

    expect(result).toMatchObject({
      contentType: 'video/mp4',
      width: 720,
      height: 1280,
      engine: 'ffmpeg',
    })
    expect(result.video.toString()).toBe('mp4-bytes')
    expect(fake.calls[0]?.command).toBe('ffmpeg-test')
    expect(fake.calls[0]?.options).toMatchObject({ shell: false, windowsHide: true })
    expect(String(fake.calls[0]?.options.cwd)).toContain('knowframe-render-gen-1-render-1-')
    expect(seen.files).toEqual(['input.png', 'text-0.txt', 'text-1.txt', 'text-2.txt'])
    expect(seen.image).toEqual(Buffer.from([1, 2, 3]))
    expect(await readdir(scratchRoot)).toEqual([])
  })

  it('ffmpeg 失败时抛出带输出尾部的错误，并清理临时目录', async () => {
    const fake = createFakeSpawn(() => ({ exitCode: 1, stderr: 'Invalid filter graph' }))
    const renderer = new FfmpegVideoRenderer(
      { ffmpegPath: 'ffmpeg', fontFile: 'f.ttf' },
      { spawnProcess: fake.spawnProcess, fileExists: () => true, scratchRoot },
    )
    await expect(renderer.render(input)).rejects.toThrow(
      'ffmpeg 渲染失败（退出码 1）：Invalid filter graph',
    )
    expect(await readdir(scratchRoot)).toEqual([])
  })

  it('有镜头图片时逐镜头写出图片并作为各镜头画面（缓推后硬切）；没有镜头图片时回落到参考图或渐变背景', async () => {
    const seen: { files: string[]; args: string[] } = { files: [], args: [] }
    const fake = createFakeSpawn(async call => {
      seen.files = (await readdir(String(call.options.cwd))).sort()
      seen.args = call.args
      await writeFile(call.args.at(-1) ?? '', Buffer.from('mp4-bytes'))
      return { exitCode: 0 }
    })
    const renderer = new FfmpegVideoRenderer(
      { ffmpegPath: 'ffmpeg-test', fontFile: 'f.ttf' },
      { spawnProcess: fake.spawnProcess, fileExists: () => true, scratchRoot },
    )
    const image = { bytes: Buffer.from([9]), extension: 'png' as const }

    await renderer.render({ ...input, shotImages: [image, { ...image, extension: 'jpg' }] })
    expect(seen.files).toEqual(expect.arrayContaining(['shot-image-0.png', 'shot-image-1.jpg']))
    expect(
      seen.args
        .filter(arg => arg.endsWith('.png') || arg.endsWith('.jpg'))
        .map(arg => arg.split(/[\\/]/).pop()),
    ).toEqual(['shot-image-0.png', 'shot-image-1.jpg'])
    expect(seen.args.join(' ')).toContain('zoompan')

    await renderer.render({ ...input })
    expect(seen.files.some(name => name.startsWith('shot-image-'))).toBe(false)
  })

  it('整段片段（shotIndex 为 WHOLE_VIDEO_SHOT_INDEX）铺满全片并裁到总帧数，不重复上传镜头图片', async () => {
    const seen: { files: string[]; args: string[] } = { files: [], args: [] }
    const fake = createFakeSpawn(async call => {
      seen.files = (await readdir(String(call.options.cwd))).sort()
      seen.args = call.args
      await writeFile(call.args.at(-1) ?? '', Buffer.from('mp4-bytes'))
      return { exitCode: 0 }
    })
    const renderer = new FfmpegVideoRenderer(
      { ffmpegPath: 'ffmpeg-test', fontFile: 'f.ttf' },
      { spawnProcess: fake.spawnProcess, fileExists: () => true, scratchRoot },
    )
    await renderer.render({
      ...input,
      clips: [{ shotIndex: WHOLE_VIDEO_SHOT_INDEX, video: Buffer.from('clip') }],
      shotImages: [{ bytes: Buffer.from([9]), extension: 'png' }],
    })
    expect(seen.files).toContain('clip-0.mp4')
    expect(seen.files.some(name => name.startsWith('shot-image-'))).toBe(false)
    const filter = seen.args[seen.args.indexOf('-filter_complex') + 1] ?? ''
    expect(filter).toContain('tpad=stop_mode=clone')
    expect(filter).toContain('trim=end_frame=')
    expect(filter).not.toContain('concat')
  })
})

const smokeIt = process.env.RUN_FFMPEG_SMOKE === '1' ? it : it.skip

describe('FfmpegVideoRenderer 真实冒烟', () => {
  smokeIt(
    '调用本机 ffmpeg 生成 2 秒 mp4',
    async () => {
      const renderer = new FfmpegVideoRenderer({ ffmpegPath: 'ffmpeg' })
      const result = await renderer.render({
        jobKey: 'smoke-test',
        title: '冒烟测试',
        durationSec: 2,
        aspectRatio: VideoAspectRatio.SQUARE,
        shots: [{ startSec: 0, endSec: 2, visual: '', caption: '100% 本地渲染 smoke' }],
        videoPrompt: 'smoke',
      })
      const dir = await mkdtemp(join(tmpdir(), 'knowframe-ffmpeg-smoke-'))
      try {
        const file = join(dir, 'smoke.mp4')
        await writeFile(file, result.video)
        const probe = spawnSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'stream=codec_type,width,height:format=duration',
            '-of',
            'json',
            file,
          ],
          { encoding: 'utf8', windowsHide: true },
        )
        const info = JSON.parse(probe.stdout) as {
          streams: { codec_type: string; width?: number; height?: number }[]
          format: { duration: string }
        }
        expect(Math.abs(Number(info.format.duration) - 2)).toBeLessThan(0.1)
        expect(info.streams.find(s => s.codec_type === 'video')).toMatchObject({
          width: 720,
          height: 720,
        })
        expect(info.streams.some(s => s.codec_type === 'audio')).toBe(true)
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
      const leftovers = (await readdir(tmpdir())).filter(name =>
        name.startsWith('knowframe-render-smoke-test-'),
      )
      expect(leftovers).toEqual([])
    },
    60_000,
  )
})
