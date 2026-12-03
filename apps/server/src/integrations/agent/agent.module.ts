/**
 * @file Agent 能力模块
 * @description 根据 AGENT_PROVIDER 选择适配器并以 AGENT_PORT 导出。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from './agent.port'
import { MockAgentAdapter } from './adapters/mock.adapter'

@Module({
  providers: [
    {
      provide: AGENT_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): AgentPort => {
        const provider = config.get('AGENT_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockAgentAdapter()
        }
      },
    },
  ],
  exports: [AGENT_PORT],
})
export class AgentModule {}
