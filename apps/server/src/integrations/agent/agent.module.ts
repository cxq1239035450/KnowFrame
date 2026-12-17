/**
 * @file Agent 能力模块
 * @description 根据 AGENT_PROVIDER 选择 mock 或 Mastra，统一包装调用记录后导出 AGENT_PORT。各项 MASTRA_*_ENGINE 可覆盖默认 MASTRA_ENGINE。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { traceAgent } from './trace-agent'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, AgentCapability, type AgentPort } from './agent.port'
import { MastraAgentAdapter, type MastraEngine } from './adapters/mastra.adapter'
import { MockAgentAdapter } from './adapters/mock.adapter'

type EngineOverrideKey =
  | 'MASTRA_VIDEO_SCRIPT_ENGINE'
  | 'MASTRA_VIDEO_COMPOSITION_ENGINE'
  | 'MASTRA_INTEL_ENGINE'
  | 'MASTRA_VIDEO_ANALYSIS_ENGINE'
  | 'MASTRA_KNOWLEDGE_ASSESS_ENGINE'
  | 'MASTRA_INTEL_SOCIAL_ENGINE'
  | 'MASTRA_PERSONA_ENGINE'
  | 'MASTRA_INTEL_SUMMARY_ENGINE'
  | 'MASTRA_ASSISTANT_ENGINE'
  | 'MASTRA_ENTERPRISE_PROFILE_ENGINE'
  | 'MASTRA_PRODUCT_VIEW_ENGINE'
  | 'MASTRA_REVIEW_LESSON_ENGINE'

const ENGINE_OVERRIDES: Record<AgentCapability, EngineOverrideKey> = {
  [AgentCapability.VIDEO_SCRIPT]: 'MASTRA_VIDEO_SCRIPT_ENGINE',
  [AgentCapability.VIDEO_COMPOSITION]: 'MASTRA_VIDEO_COMPOSITION_ENGINE',
  [AgentCapability.INTEL_COLLECT]: 'MASTRA_INTEL_ENGINE',
  [AgentCapability.VIDEO_ANALYSIS]: 'MASTRA_VIDEO_ANALYSIS_ENGINE',
  [AgentCapability.KNOWLEDGE_ASSESS]: 'MASTRA_KNOWLEDGE_ASSESS_ENGINE',
  [AgentCapability.INTEL_SOCIAL]: 'MASTRA_INTEL_SOCIAL_ENGINE',
  [AgentCapability.AUDIENCE_PERSONA]: 'MASTRA_PERSONA_ENGINE',
  [AgentCapability.INTEL_SOCIAL_SUMMARY]: 'MASTRA_INTEL_SUMMARY_ENGINE',
  [AgentCapability.ASSISTANT_CHAT]: 'MASTRA_ASSISTANT_ENGINE',
  [AgentCapability.ENTERPRISE_PROFILE]: 'MASTRA_ENTERPRISE_PROFILE_ENGINE',
  [AgentCapability.PRODUCT_VIEWS]: 'MASTRA_PRODUCT_VIEW_ENGINE',
  [AgentCapability.REVIEW_LESSONS]: 'MASTRA_REVIEW_LESSON_ENGINE',
}

/** 按能力解析 CLI：能力单独配置时优先，否则使用默认引擎 */
export function resolveMastraEngines(
  config: ConfigService<Env, true>,
): Record<AgentCapability, MastraEngine> {
  const fallback = config.get('MASTRA_ENGINE', { infer: true })
  const entries = Object.entries(ENGINE_OVERRIDES) as [AgentCapability, EngineOverrideKey][]
  return Object.fromEntries(
    entries.map(([capability, key]) => [capability, config.get(key, { infer: true }) ?? fallback]),
  ) as Record<AgentCapability, MastraEngine>
}

const RAW_AGENT_PORT = Symbol('RAW_AGENT_PORT')

@Module({
  providers: [
    {
      provide: RAW_AGENT_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): AgentPort => {
        const provider = config.get('AGENT_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockAgentAdapter()
          case 'mastra': {
            const apiUrl = config.get('MASTRA_API_URL', { infer: true })
            if (!apiUrl) throw new Error('AGENT_PROVIDER=mastra 时必须配置 MASTRA_API_URL')
            return new MastraAgentAdapter({
              apiUrl,
              apiKey: config.get('MASTRA_API_KEY', { infer: true }),
              workflows: {
                agy: config.get('MASTRA_AGY_WORKFLOW_ID', { infer: true }),
                codex: config.get('MASTRA_CODEX_WORKFLOW_ID', { infer: true }),
              },
              defaultEngine: config.get('MASTRA_ENGINE', { infer: true }),
              engines: resolveMastraEngines(config),
              requestTimeoutMs: config.get('MASTRA_REQUEST_TIMEOUT_MS', { infer: true }),
              pollIntervalMs: config.get('MASTRA_POLL_INTERVAL_MS', { infer: true }),
            })
          }
        }
      },
    },
    {
      provide: AGENT_PORT,
      inject: [RAW_AGENT_PORT, AgentTraceService],
      useFactory: traceAgent,
    },
  ],
  exports: [AGENT_PORT],
})
export class AgentModule {}
