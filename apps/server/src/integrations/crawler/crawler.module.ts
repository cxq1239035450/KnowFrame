/**
 * @file 采集能力模块
 * @description 根据 CRAWLER_PROVIDER 选择适配器（mock、直连 Firecrawl 或经 intel-crawler-hub 调度）并以 CRAWLER_PORT 导出。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { CRAWLER_PORT, type CrawlerPort } from './crawler.port'
import { CrawlerHubCrawlerAdapter } from './adapters/crawler-hub.adapter'
import { FirecrawlCrawlerAdapter } from './adapters/firecrawl.adapter'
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
          case 'firecrawl': {
            const apiUrl = config.get('FIRECRAWL_API_URL', { infer: true })
            if (!apiUrl) throw new Error('CRAWLER_PROVIDER=firecrawl 时必须配置 FIRECRAWL_API_URL')
            return new FirecrawlCrawlerAdapter({
              apiUrl,
              apiKey: config.get('FIRECRAWL_API_KEY', { infer: true }),
              timeoutMs: config.get('FIRECRAWL_TIMEOUT_MS', { infer: true }),
              maxContentChars: config.get('FIRECRAWL_MAX_CONTENT_CHARS', { infer: true }),
            })
          }
          case 'crawler-hub': {
            const baseUrl = config.get('CRAWLER_HUB_URL', { infer: true })
            const apiKey = config.get('CRAWLER_HUB_API_KEY', { infer: true })
            if (!baseUrl || !apiKey) {
              throw new Error(
                'CRAWLER_PROVIDER=crawler-hub 时必须配置 CRAWLER_HUB_URL 与 CRAWLER_HUB_API_KEY',
              )
            }
            return new CrawlerHubCrawlerAdapter({
              baseUrl,
              apiKey,
              timeoutMs: config.get('CRAWLER_HUB_TIMEOUT_MS', { infer: true }),
              maxContentChars: config.get('CRAWLER_HUB_MAX_CONTENT_CHARS', { infer: true }),
            })
          }
        }
      },
    },
  ],
  exports: [CRAWLER_PORT],
})
export class CrawlerModule {}
