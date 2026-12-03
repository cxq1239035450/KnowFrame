/**
 * @file 大模型能力模块
 * @description 根据 LLM_PROVIDER 选择适配器并以 LLM_PORT 导出。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { LLM_PORT, type LlmPort } from './llm.port'
import { MockLlmAdapter } from './adapters/mock.adapter'

@Module({
  providers: [
    {
      provide: LLM_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): LlmPort => {
        const provider = config.get('LLM_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockLlmAdapter()
        }
      },
    },
  ],
  exports: [LLM_PORT],
})
export class LlmModule {}
