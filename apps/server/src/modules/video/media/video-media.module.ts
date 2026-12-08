/**
 * @file 视频渲染模块
 * @description 根据 VIDEO_RENDERER 选择渲染器（mock、ffmpeg、remotion）并以 VIDEO_RENDERER 导出；remotion 渲染器通过 AgentModule 导出的 AGENT_PORT 让 Agent 编写画面代码。
 */
import { resolve } from 'path'
import { Logger, Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { AgentModule } from '@integrations/agent/agent.module'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { FfmpegVideoRenderer } from './ffmpeg.renderer'
import { MockVideoRenderer } from './mock.renderer'
import { RemotionVideoRenderer } from './remotion.renderer'
import { VIDEO_RENDERER, type VideoRenderer } from './video-renderer'

function createVideoRenderer(config: ConfigService<Env, true>, agent: AgentPort): VideoRenderer {
  const renderer = config.get('VIDEO_RENDERER', { infer: true })
  switch (renderer) {
    case 'mock':
      return new MockVideoRenderer()
    case 'ffmpeg':
      return new FfmpegVideoRenderer({
        ffmpegPath: config.get('FFMPEG_PATH', { infer: true }),
        fontFile: config.get('VIDEO_FONT_FILE', { infer: true }),
      })
    case 'remotion':
      return new RemotionVideoRenderer(
        {
          // 相对路径按 apps/server（进程工作目录）解析
          projectDir: resolve(process.cwd(), config.get('REMOTION_PROJECT_DIR', { infer: true })),
          licenseKey: config.get('REMOTION_LICENSE_KEY', { infer: true }),
          ffprobePath: config.get('FFPROBE_PATH', { infer: true }),
          authorTimeoutMs: config.get('REMOTION_AUTHOR_TIMEOUT_MS', { infer: true }),
          renderTimeoutMs: config.get('REMOTION_RENDER_TIMEOUT_MS', { infer: true }),
        },
        agent,
      )
  }
}

@Module({
  imports: [AgentModule],
  providers: [
    {
      provide: VIDEO_RENDERER,
      inject: [ConfigService, AGENT_PORT],
      useFactory: (config: ConfigService<Env, true>, agent: AgentPort): VideoRenderer => {
        const renderer = createVideoRenderer(config, agent)
        new Logger(VideoMediaModule.name).log({
          msg: '已选择视频渲染器',
          engine: renderer.engine.id,
          label: renderer.engine.label,
        })
        return renderer
      },
    },
  ],
  exports: [VIDEO_RENDERER],
})
export class VideoMediaModule {}
