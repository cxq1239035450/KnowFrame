/**
 * @file 采集能力模块
 * @description 根据 CRAWLER_PROVIDER 选择适配器并以 CRAWLER_PORT 导出。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { CRAWLER_PORT, type CrawlerPort } from './crawler.port'
import { MockCrawlerAdapter } from './adapters/mock.adapter'

@Module({
  providers: [
    {
      provide: CRAWLER_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): CrawlerPort => {
        const provider = config.get('CRAWLER_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockCrawlerAdapter()
        }
      },
    },
  ],
  exports: [CRAWLER_PORT],
})
export class CrawlerModule {}
