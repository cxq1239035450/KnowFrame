/**
 * @file 视频生成能力模块
 * @description 根据 VIDEO_GEN_PROVIDER 导出异步生成接口，供视频模块持久化与恢复镜头任务。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { VIDEO_GEN_PORT, type VideoGenPort } from './video-gen.port'
import { MockVideoGenAdapter } from './adapters/mock.adapter'
import { ComfyUiVideoGenAdapter } from './adapters/comfyui.adapter'

@Module({
  providers: [
    {
      provide: VIDEO_GEN_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): VideoGenPort => {
        const provider = config.get('VIDEO_GEN_PROVIDER', { infer: true })
        switch (provider) {
          case 'comfyui':
            return new ComfyUiVideoGenAdapter({
              baseUrl: config.get('COMFYUI_API_URL', { infer: true })!,
              resolution: config.get('COMFYUI_VIDEO_RESOLUTION', { infer: true }),
              requestTimeoutMs: config.get('COMFYUI_REQUEST_TIMEOUT_MS', { infer: true }),
              maxVideoBytes: config.get('COMFYUI_MAX_VIDEO_BYTES', { infer: true }),
            })
          case 'mock':
            return new MockVideoGenAdapter()
        }
      },
    },
  ],
  exports: [VIDEO_GEN_PORT],
})
export class VideoGenModule {}
