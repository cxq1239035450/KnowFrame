/**
 * @file Agent 模块引擎解析测试
 * @description 验证 Mastra 下每项能力的 CLI 解析：单独配置的 MASTRA_*_ENGINE 优先，未配置时沿用 MASTRA_ENGINE，覆盖全部能力（含爆款内容采集、用户画像、企业画像与产品三视图）。
 */
import { validateEnv } from '@configs/env.config'
import { resolveMastraEngines } from '../agent/agent.module'
import { AgentCapability } from '../agent/agent.port'

const configOf = (raw: Record<string, string>) => {
  const env = validateEnv({ DB_USERNAME: 'u', DB_PASSWORD: 'p', DB_DATABASE: 'd', ...raw })
  return { get: (key: keyof typeof env) => env[key] }
}

describe('resolveMastraEngines', () => {
  it('能力单独配置时优先，其余沿用 MASTRA_ENGINE', () => {
    const engines = resolveMastraEngines(
      configOf({
        MASTRA_ENGINE: 'agy',
        MASTRA_INTEL_SOCIAL_ENGINE: 'codex',
        MASTRA_PERSONA_ENGINE: '',
      }) as never,
    )
    expect(Object.keys(engines).sort()).toEqual(Object.values(AgentCapability).sort())
    expect(engines[AgentCapability.INTEL_SOCIAL]).toBe('codex')
    expect(engines[AgentCapability.AUDIENCE_PERSONA]).toBe('agy')
    expect(engines[AgentCapability.INTEL_COLLECT]).toBe('agy')
  })

  it('MASTRA_PERSONA_ENGINE 可单独切到 codex', () => {
    const engines = resolveMastraEngines(
      configOf({ MASTRA_ENGINE: 'agy', MASTRA_PERSONA_ENGINE: 'codex' }) as never,
    )
    expect(engines[AgentCapability.AUDIENCE_PERSONA]).toBe('codex')
  })

  it('企业画像可单独配置', () => {
    const engines = resolveMastraEngines(
      configOf({
        MASTRA_ENGINE: 'agy',
        MASTRA_ENTERPRISE_PROFILE_ENGINE: 'codex',
      }) as never,
    )
    expect(engines[AgentCapability.ENTERPRISE_PROFILE]).toBe('codex')
  })

  it('产品三视图可单独切换 CLI，未配置时沿用 MASTRA_ENGINE', () => {
    expect(
      resolveMastraEngines(
        configOf({ MASTRA_ENGINE: 'codex', MASTRA_PRODUCT_VIEW_ENGINE: 'agy' }) as never,
      )[AgentCapability.PRODUCT_VIEWS],
    ).toBe('agy')
    expect(
      resolveMastraEngines(configOf({ MASTRA_ENGINE: 'codex' }) as never)[
        AgentCapability.PRODUCT_VIEWS
      ],
    ).toBe('codex')
  })
})
