/**
 * @file Wiki 能力模块
 * @description 根据 WIKI_PROVIDER 选择适配器（mock 或 Wiki.js）并以 WIKI_PORT 导出。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { MockWikiAdapter } from './adapters/mock.adapter'
import { WikiJsAdapter } from './adapters/wikijs.adapter'
import { WIKI_PORT, type WikiPort } from './wiki.port'

@Module({
  providers: [
    {
      provide: WIKI_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): WikiPort => {
        const provider = config.get('WIKI_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockWikiAdapter()
          case 'wikijs': {
            const apiUrl = config.get('WIKIJS_API_URL', { infer: true })
            const apiKey = config.get('WIKIJS_API_KEY', { infer: true })
            if (!apiUrl || !apiKey)
              throw new Error('WIKI_PROVIDER=wikijs 时必须配置 WIKIJS_API_URL 与 WIKIJS_API_KEY')
            return new WikiJsAdapter({
              apiUrl,
              apiKey,
              locale: config.get('WIKIJS_LOCALE', { infer: true }),
              timeoutMs: config.get('WIKIJS_TIMEOUT_MS', { infer: true }),
            })
          }
        }
      },
    },
  ],
  exports: [WIKI_PORT],
})
export class WikiModule {}
