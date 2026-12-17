/**
 * @file 视频渲染模块测试
 * @description 验证 VideoMediaModule 按 VIDEO_RENDERER 注入对应的渲染器。
 */
import { ConfigModule } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { FfmpegVideoRenderer } from '../media/ffmpeg.renderer'
import { MockVideoRenderer } from '../media/mock.renderer'
import { RemotionVideoRenderer } from '../media/remotion.renderer'
import { VideoMediaModule } from '../media/video-media.module'
import { VIDEO_RENDERER, type VideoRenderer } from '../media/video-renderer'

async function resolveRenderer(renderer: string): Promise<VideoRenderer> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        load: [
          () => ({
            AGENT_PROVIDER: 'mock',
            VIDEO_RENDERER: renderer,
            FFMPEG_PATH: 'ffmpeg',
            FFPROBE_PATH: 'ffprobe',
            REMOTION_PROJECT_DIR: '../../tools/remotion-video',
            REMOTION_LICENSE_KEY: 'free-license',
            REMOTION_AUTHOR_TIMEOUT_MS: 1000,
            REMOTION_RENDER_TIMEOUT_MS: 1000,
          }),
        ],
      }),
      VideoMediaModule,
    ],
  })
    .useMocker(token => (token === AgentTraceService ? { run: jest.fn() } : undefined))
    .compile()
  return moduleRef.get<VideoRenderer>(VIDEO_RENDERER)
}

describe('VideoMediaModule', () => {
  it.each([
    ['mock', MockVideoRenderer],
    ['ffmpeg', FfmpegVideoRenderer],
    ['remotion', RemotionVideoRenderer],
  ])('VIDEO_RENDERER=%s 时注入对应渲染器', async (name, type) => {
    const renderer = await resolveRenderer(name)
    expect(renderer).toBeInstanceOf(type)
    expect(renderer.engine.id).toBe(name)
  })
})
