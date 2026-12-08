/**
 * @file 配音能力模块
 * @description 根据 TTS_PROVIDER 选择适配器并以 TTS_PORT 导出。当前没有业务模块 import 本模块，保留供后续自动配音使用。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { TTS_PORT, type TtsPort } from './tts.port'
import { MockTtsAdapter } from './adapters/mock.adapter'

@Module({
  providers: [
    {
      provide: TTS_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): TtsPort => {
        const provider = config.get('TTS_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockTtsAdapter()
        }
      },
    },
  ],
  exports: [TTS_PORT],
})
export class TtsModule {}
