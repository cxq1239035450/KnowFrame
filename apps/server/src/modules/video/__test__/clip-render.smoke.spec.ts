/**
 * @file 镜头合成真实冒烟测试
 * @description RUN_CLIP_RENDER_SMOKE=1 时以本地色块 MP4 验证 FFmpeg 和 Remotion 的多镜头合成，不提交付费任务。
 */
import { randomUUID } from 'crypto'
import { existsSync } from 'fs'
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { z } from 'zod'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { FfmpegVideoRenderer } from '../media/ffmpeg.renderer'
import { RemotionVideoRenderer } from '../media/remotion.renderer'
import { runProcess } from '../media/process.util'
import type { RenderClipInput } from '../media/video-renderer'

const smokeIt = process.env.RUN_CLIP_RENDER_SMOKE === '1' ? it : it.skip
const ProbeSchema = z.object({
  streams: z.array(z.object({ width: z.number(), height: z.number() })),
  format: z.object({ duration: z.coerce.number() }),
})

describe('真实镜头合成', () => {
  const projectDir = resolve('../../tools/remotion-video')
  const skillPath = join(projectDir, '.agents/skills/remotion-best-practices/SKILL.md')
  const renderers = [
    {
      name: 'FFmpeg',
      renderer: new FfmpegVideoRenderer({ ffmpegPath: 'ffmpeg' }),
      available: true,
    },
    {
      name: existsSync(skillPath)
        ? 'Remotion'
        : 'Remotion（跳过原因：项目缺少 remotion-best-practices/SKILL.md）',
      renderer: new RemotionVideoRenderer(
        {
          projectDir,
          licenseKey: 'free-license',
          ffprobePath: 'ffprobe',
          authorTimeoutMs: 1000,
          renderTimeoutMs: 120_000,
        },
        new MockAgentAdapter(),
      ),
      available: existsSync(skillPath),
    },
  ]
  for (const { name, renderer, available } of renderers) {
    const run = available ? smokeIt : it.skip
    run(
      name + ' 两段素材按小数秒裁切并生成 3 秒成片',
      async () => {
        const dir = await mkdtemp(join(tmpdir(), 'knowframe-clip-smoke-'))
        try {
          const clips: RenderClipInput['clips'] = []
          for (const [index, color] of ['red', 'blue'].entries()) {
            const file = join(dir, `source-${index}.mp4`)
            await runProcess(
              'ffmpeg',
              [
                '-hide_banner',
                '-loglevel',
                'error',
                '-f',
                'lavfi',
                '-i',
                `color=c=${color}:s=320x320:r=30`,
                '-t',
                '2',
                '-c:v',
                'libx264',
                '-pix_fmt',
                'yuv420p',
                '-y',
                file,
              ],
              { label: '冒烟素材', cwd: dir, timeoutMs: 30_000 },
            )
            clips.push({ shotIndex: index, video: await readFile(file) })
          }
          const input: RenderClipInput = {
            jobKey: `clip-smoke-${randomUUID()}`,
            title: '镜头测试',
            durationSec: 3,
            aspectRatio: '1:1',
            shots: [
              { startSec: 0, endSec: 1.3, visual: 'red', caption: '第一镜头' },
              { startSec: 1.3, endSec: 3, visual: 'blue', caption: '第二镜头' },
            ],
            videoPrompt: '',
            clips,
          }
          const result = await renderer.render(input)
          const file = join(dir, `${renderer.engine.id}.mp4`)
          await writeFile(file, result.video)
          const probe = await runProcess(
            'ffprobe',
            [
              '-v',
              'error',
              '-select_streams',
              'v:0',
              '-show_entries',
              'stream=width,height:format=duration',
              '-of',
              'json',
              file,
            ],
            { label: '冒烟校验', cwd: dir, timeoutMs: 30_000 },
          )
          const info = ProbeSchema.parse(JSON.parse(probe.stdout) as unknown)
          expect(info.streams[0]).toEqual({ width: 720, height: 720 })
          expect(Math.abs(info.format.duration - 3)).toBeLessThan(0.1)
        } finally {
          await rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
        }
      },
      180_000,
    )
  }
})
