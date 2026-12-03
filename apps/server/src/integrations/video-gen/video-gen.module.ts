/**
 * @file 视频生成能力模块
 * @description 根据 VIDEO_GEN_PROVIDER 选择适配器并以 VIDEO_GEN_PORT 导出。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { VIDEO_GEN_PORT, type VideoGenPort } from './video-gen.port'
import { MockVideoGenAdapter } from './adapters/mock.adapter'

@Module({
  providers: [
    {
      provide: VIDEO_GEN_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): VideoGenPort => {
        const provider = config.get('VIDEO_GEN_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockVideoGenAdapter()
        }
      },
    },
  ],
  exports: [VIDEO_GEN_PORT],
})
export class VideoGenModule {}
