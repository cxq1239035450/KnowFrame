/**
 * @file 环境变量校验测试
 * @description 验证必填项缺失报错、空字符串视为未配置、启用 Firecrawl、Wiki.js 时必须配置服务地址与密钥，启用 OpenAI 兼容大模型时必须配置地址与对话模型、首页助手驱动的默认值，以及热门视频、用户画像与每日定时采集的默认值和时区校验。
 */
import { validateEnv } from '../env.config'

const base = { DB_USERNAME: 'u', DB_PASSWORD: 'p', DB_DATABASE: 'd' }

describe('validateEnv', () => {
  it('只填必填项时其余使用默认值，空字符串视为未配置', () => {
    const env = validateEnv({ ...base, REDIS_PASSWORD: '', FIRECRAWL_API_URL: '' })
    expect(env.CRAWLER_PROVIDER).toBe('mock')
    expect(env.REDIS_PASSWORD).toBeUndefined()
    expect(env.FIRECRAWL_API_URL).toBeUndefined()
    expect(env.FIRECRAWL_TIMEOUT_MS).toBe(60_000)
  })

  it('缺少数据库配置时报错', () => {
    expect(() => validateEnv({})).toThrow('DB_USERNAME')
  })

  it('CRAWLER_PROVIDER=firecrawl 时必须配置合法的 FIRECRAWL_API_URL', () => {
    expect(() => validateEnv({ ...base, CRAWLER_PROVIDER: 'firecrawl' })).toThrow(
      'FIRECRAWL_API_URL',
    )
    expect(() =>
      validateEnv({ ...base, CRAWLER_PROVIDER: 'firecrawl', FIRECRAWL_API_URL: 'not a url' }),
    ).toThrow('FIRECRAWL_API_URL')
    const env = validateEnv({
      ...base,
      CRAWLER_PROVIDER: 'firecrawl',
      FIRECRAWL_API_URL: 'http://192.168.6.38:3002',
      FIRECRAWL_TIMEOUT_MS: '30000',
    })
    expect(env.FIRECRAWL_API_URL).toBe('http://192.168.6.38:3002')
    expect(env.FIRECRAWL_TIMEOUT_MS).toBe(30_000)
  })

  it('WIKI_PROVIDER=wikijs 时必须配置地址与 API Key，归档目录去掉首尾斜杠', () => {
    expect(() => validateEnv({ ...base, WIKI_PROVIDER: 'wikijs' })).toThrow('WIKIJS_API_URL')
    expect(() =>
      validateEnv({ ...base, WIKI_PROVIDER: 'wikijs', WIKIJS_API_URL: 'http://192.168.6.38:8080' }),
    ).toThrow('WIKIJS_API_KEY')
    const env = validateEnv({
      ...base,
      WIKI_PROVIDER: 'wikijs',
      WIKIJS_API_URL: 'http://192.168.6.38:8080',
      WIKIJS_API_KEY: 'key',
      WIKI_ARCHIVE_PATH_PREFIX: '/kf/archive/',
      WIKI_PUBLISH_ENABLED: 'false',
    })
    expect(env.WIKI_ARCHIVE_PATH_PREFIX).toBe('kf/archive')
    expect(env.WIKI_PUBLISH_ENABLED).toBe(false)
    expect(env.WIKIJS_LOCALE).toBe('en')
  })

  it('热门视频、用户画像与每日定时采集的默认值', () => {
    const env = validateEnv({ ...base, MASTRA_INTEL_SOCIAL_ENGINE: '', MASTRA_PERSONA_ENGINE: '' })
    expect(env).toMatchObject({
      INTEL_SOCIAL_MAX_VIDEOS: 20,
      INTEL_SOCIAL_TIMEOUT_MS: 1_200_000,
      INTEL_PERSONA_MAX_VIDEOS: 30,
      INTEL_PERSONA_TIMEOUT_MS: 600_000,
      INTEL_SCHEDULE_ENABLED: false,
      INTEL_SCHEDULE_CRON: '0 8 * * *',
      INTEL_SCHEDULE_TZ: 'Asia/Shanghai',
    })
    expect(env.MASTRA_INTEL_SOCIAL_ENGINE).toBeUndefined()
    expect(env.MASTRA_PERSONA_ENGINE).toBeUndefined()
    expect(
      validateEnv({ ...base, INTEL_SCHEDULE_ENABLED: 'true', MASTRA_PERSONA_ENGINE: 'codex' }),
    ).toMatchObject({ INTEL_SCHEDULE_ENABLED: true, MASTRA_PERSONA_ENGINE: 'codex' })
  })

  it('热门视频数量越界或时区无效时报错', () => {
    expect(() => validateEnv({ ...base, INTEL_SOCIAL_MAX_VIDEOS: '51' })).toThrow(
      'INTEL_SOCIAL_MAX_VIDEOS',
    )
    expect(() => validateEnv({ ...base, INTEL_SCHEDULE_TZ: 'Mars/Base' })).toThrow(
      'INTEL_SCHEDULE_TZ',
    )
  })

  it('首页助手默认走 agent 驱动；LLM_PROVIDER=openai-compatible 时必须配置地址与对话模型', () => {
    expect(validateEnv(base)).toMatchObject({
      ASSISTANT_DRIVER: 'agent',
      LLM_PROVIDER: 'mock',
      LLM_REQUEST_TIMEOUT_MS: 60_000,
    })
    expect(() => validateEnv({ ...base, LLM_PROVIDER: 'openai-compatible' })).toThrow(
      'LLM_API_URL',
    )
    expect(() =>
      validateEnv({
        ...base,
        LLM_PROVIDER: 'openai-compatible',
        LLM_API_URL: 'https://api.openai.com/v1',
      }),
    ).toThrow('LLM_CHAT_MODEL')
    const env = validateEnv({
      ...base,
      ASSISTANT_DRIVER: 'llm',
      LLM_PROVIDER: 'openai-compatible',
      LLM_API_URL: 'https://api.openai.com/v1',
      LLM_CHAT_MODEL: 'gpt-4.1-mini',
      LLM_EMBEDDING_MODEL: '',
    })
    expect(env).toMatchObject({ ASSISTANT_DRIVER: 'llm', LLM_CHAT_MODEL: 'gpt-4.1-mini' })
    expect(env.LLM_EMBEDDING_MODEL).toBeUndefined()
    expect(() => validateEnv({ ...base, ASSISTANT_DRIVER: 'mastra' })).toThrow('ASSISTANT_DRIVER')
  })

  it('不支持的适配器名称报错', () => {
    expect(() => validateEnv({ ...base, CRAWLER_PROVIDER: 'scrapy' })).toThrow('CRAWLER_PROVIDER')
  })
})
