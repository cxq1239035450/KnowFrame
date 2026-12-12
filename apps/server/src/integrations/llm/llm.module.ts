/**
 * @file 大模型能力模块
 * @description 根据 LLM_PROVIDER 选择适配器（mock 或 OpenAI 兼容接口）并以 LLM_PORT 导出。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { LLM_PORT, type LlmPort } from './llm.port'
import { MockLlmAdapter } from './adapters/mock.adapter'
import { OpenAiCompatibleLlmAdapter } from './adapters/openai-compatible.adapter'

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
          case 'openai-compatible': {
            const apiUrl = config.get('LLM_API_URL', { infer: true })
            const chatModel = config.get('LLM_CHAT_MODEL', { infer: true })
            if (!apiUrl || !chatModel) {
              throw new Error(
                'LLM_PROVIDER=openai-compatible 时必须配置 LLM_API_URL 与 LLM_CHAT_MODEL',
              )
            }
            return new OpenAiCompatibleLlmAdapter({
              apiUrl,
              apiKey: config.get('LLM_API_KEY', { infer: true }),
              chatModel,
              embeddingModel: config.get('LLM_EMBEDDING_MODEL', { infer: true }),
              requestTimeoutMs: config.get('LLM_REQUEST_TIMEOUT_MS', { infer: true }),
            })
          }
        }
      },
    },
  ],
  exports: [LLM_PORT],
})
export class LlmModule {}
