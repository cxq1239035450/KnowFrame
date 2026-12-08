/**
 * @file 视频发布能力模块
 * @description 根据 PUBLISHER_PROVIDER 选择适配器并以 PUBLISHER_PORT 导出；mock 适配器的发布耗时与模拟失败比例来自配置。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { PUBLISHER_PORT, type PublisherPort } from './publisher.port'
import { MockPublisherAdapter } from './adapters/mock.adapter'

@Module({
  providers: [
    {
      provide: PUBLISHER_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): PublisherPort => {
        const provider = config.get('PUBLISHER_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockPublisherAdapter({
              delayMs: config.get('PUBLISHER_MOCK_DELAY_MS', { infer: true }),
              failureRate: config.get('PUBLISHER_MOCK_FAILURE_RATE', { infer: true }),
            })
        }
      },
    },
  ],
  exports: [PUBLISHER_PORT],
})
export class PublisherModule {}
