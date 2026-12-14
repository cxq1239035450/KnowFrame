/**
 * @file 配音能力模块
 * @description 根据 TTS_PROVIDER 选择适配器并以 TTS_PORT 导出。真实配音仅在显式配置 Windows 本地引擎时启用。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { TTS_PORT, type TtsPort } from './tts.port'
import { SapiTtsAdapter } from './adapters/sapi.adapter'
import { MockTtsAdapter } from './adapters/mock.adapter'

@Module({
  providers: [
    {
      provide: TTS_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): TtsPort => {
        const provider = config.get('TTS_PROVIDER', { infer: true })
        switch (provider) {
          case 'sapi':
            return new SapiTtsAdapter()
          case 'mock':
            return new MockTtsAdapter()
        }
      },
    },
  ],
  exports: [TTS_PORT],
})
export class TtsModule {}
