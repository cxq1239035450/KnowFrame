/**
 * @file bot 校验能力模块
 * @description 根据 REVIEWER_PROVIDER 选择适配器（mock 或 Rakazo）并以 REVIEWER_PORT 导出；Rakazo 下每类校验对象使用 RAKAZO_*_BOT 指定的 bot，爆款内容采集复用情报校验 bot（RAKAZO_INTEL_BOT）。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { ScorecardSubject } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { MockReviewerAdapter } from './adapters/mock.adapter'
import { RakazoReviewerAdapter } from './adapters/rakazo.adapter'
import { REVIEWER_PORT, type ReviewerPort } from './reviewer.port'

@Module({
  providers: [
    {
      provide: REVIEWER_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ReviewerPort => {
        const provider = config.get('REVIEWER_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockReviewerAdapter()
          case 'rakazo': {
            const url = config.get('RAKAZO_URL', { infer: true })
            const apiKey = config.get('RAKAZO_API_KEY', { infer: true })
            if (!url || !apiKey) {
              throw new Error('REVIEWER_PROVIDER=rakazo 时必须配置 RAKAZO_URL 与 RAKAZO_API_KEY')
            }
            return new RakazoReviewerAdapter({
              url,
              apiKey,
              bots: {
                [ScorecardSubject.INTEL_COLLECTION]: config.get('RAKAZO_INTEL_BOT', {
                  infer: true,
                }),
                // 爆款内容采集与情报采集使用同一个 bot
                [ScorecardSubject.INTEL_SOCIAL]: config.get('RAKAZO_INTEL_BOT', { infer: true }),
                [ScorecardSubject.VIDEO_ANALYSIS]: config.get('RAKAZO_VIDEO_ANALYSIS_BOT', {
                  infer: true,
                }),
                [ScorecardSubject.VIDEO_SCRIPT]: config.get('RAKAZO_VIDEO_SCRIPT_BOT', {
                  infer: true,
                }),
              },
              requestTimeoutMs: config.get('RAKAZO_REQUEST_TIMEOUT_MS', { infer: true }),
              pollIntervalMs: config.get('RAKAZO_POLL_INTERVAL_MS', { infer: true }),
            })
          }
        }
      },
    },
  ],
  exports: [REVIEWER_PORT],
})
export class ReviewerModule {}
