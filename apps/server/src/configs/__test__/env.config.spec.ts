/**
 * @file 环境变量校验测试
 * @description 验证必填项缺失报错、空字符串视为未配置、启用 Firecrawl、Wiki.js 时必须配置服务地址与密钥，启用 OpenAI 兼容大模型时必须配置地址与对话模型、首页助手驱动的默认值，热门视频、用户画像与每日定时采集的默认值和时区校验，产品三视图超时与生图引擎的默认值和校验，ComfyUI 镜头生成的地址与存储约束（不再要求旧渲染器），以及生产环境或 API/worker 分进程时禁止 mock 存储。
 */
import { validateEnv } from '../env.config'

const base = { DB_USERNAME: 'u', DB_PASSWORD: 'p', DB_DATABASE: 'd' }

describe('validateEnv', () => {
  it('OSS 需要独立凭据，私有存储前缀与 HTTPS 区域端点经过校验', () => {
    expect(() => validateEnv({ ...base, STORAGE_PROVIDER: 'oss' })).toThrow('OSS_ACCESS_KEY_ID')
    const oss = {
      ...base,
      STORAGE_PROVIDER: 'oss',
      OSS_REGION: 'oss-cn-hangzhou',
      OSS_BUCKET: 'knowframe-test',
      OSS_ACCESS_KEY_ID: 'id',
      OSS_ACCESS_KEY_SECRET: 'secret',
    }
    expect(validateEnv(oss)).toMatchObject({
      STORAGE_PROVIDER: 'oss',
      OSS_PREFIX: 'knowframe',
      OSS_LOCAL_FALLBACK_ENABLED: false,
    })
    expect(() =>
      validateEnv({ ...oss, OSS_ENDPOINT: 'http://oss-cn-hangzhou.aliyuncs.com' }),
    ).toThrow('OSS_ENDPOINT')
    expect(() => validateEnv({ ...oss, OSS_PREFIX: '../escape' })).toThrow('OSS_PREFIX')
    expect(() => validateEnv({ ...oss, OSS_SIGNED_URL_TTL_SEC: '7200' })).toThrow(
      'OSS_SIGNED_URL_TTL_SEC',
    )
  })
  it('ComfyUI 必须配置合法地址与持久化存储，不再依赖旧渲染器 VIDEO_RENDERER', () => {
    const comfy = {
      ...base,
      VIDEO_GEN_PROVIDER: 'comfyui',
      STORAGE_PROVIDER: 'local',
    }
    expect(() => validateEnv(comfy)).toThrow('COMFYUI_API_URL')
    expect(() => validateEnv({ ...comfy, COMFYUI_API_URL: 'http://user:secret@host' })).toThrow(
      'COMFYUI_API_URL',
    )
    expect(() =>
      validateEnv({ ...comfy, COMFYUI_API_URL: 'http://host', STORAGE_PROVIDER: 'mock' }),
    ).toThrow('STORAGE_PROVIDER')
    expect(validateEnv({ ...comfy, COMFYUI_API_URL: 'http://host' }).VIDEO_RENDERER).toBe('mock')
    expect(validateEnv({ ...comfy, COMFYUI_API_URL: 'http://host' }).COMFYUI_POLL_INTERVAL_MS).toBe(
      5000,
    )
  })
  it('只填必填项时其余使用默认值，空字符串视为未配置', () => {
    const env = validateEnv({ ...base, REDIS_PASSWORD: '', FIRECRAWL_API_URL: '' })
    expect(env.CRAWLER_PROVIDER).toBe('mock')
    expect(env.REDIS_PASSWORD).toBeUndefined()
    expect(env.FIRECRAWL_API_URL).toBeUndefined()
    expect(env.FIRECRAWL_TIMEOUT_MS).toBe(60_000)
    expect(env.VIDEO_SCRIPT_AUTO_REVISE_ENABLED).toBe(false)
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
      FIRECRAWL_API_URL: 'http://127.0.0.1:3002',
      FIRECRAWL_TIMEOUT_MS: '30000',
    })
    expect(env.FIRECRAWL_API_URL).toBe('http://127.0.0.1:3002')
    expect(env.FIRECRAWL_TIMEOUT_MS).toBe(30_000)
  })

  it('CRAWLER_PROVIDER=crawler-hub 时必须配置 hub 地址与 API Key', () => {
    expect(() => validateEnv({ ...base, CRAWLER_PROVIDER: 'crawler-hub' })).toThrow(
      'CRAWLER_HUB_URL',
    )
    expect(() =>
      validateEnv({
        ...base,
        CRAWLER_PROVIDER: 'crawler-hub',
        CRAWLER_HUB_URL: 'http://hub.example.com:8800',
      }),
    ).toThrow('CRAWLER_HUB_API_KEY')
    const env = validateEnv({
      ...base,
      CRAWLER_PROVIDER: 'crawler-hub',
      CRAWLER_HUB_URL: 'http://hub.example.com:8800',
      CRAWLER_HUB_API_KEY: 'hub-key',
    })
    expect(env.CRAWLER_PROVIDER).toBe('crawler-hub')
    expect(env.CRAWLER_HUB_TIMEOUT_MS).toBe(120_000)
    expect(env.CRAWLER_HUB_MAX_CONTENT_CHARS).toBe(20_000)
  })

  it('WIKI_PROVIDER=wikijs 时必须配置地址与 API Key，归档目录去掉首尾斜杠', () => {
    expect(() => validateEnv({ ...base, WIKI_PROVIDER: 'wikijs' })).toThrow('WIKIJS_API_URL')
    expect(() =>
      validateEnv({ ...base, WIKI_PROVIDER: 'wikijs', WIKIJS_API_URL: 'http://127.0.0.1:8080' }),
    ).toThrow('WIKIJS_API_KEY')
    const env = validateEnv({
      ...base,
      WIKI_PROVIDER: 'wikijs',
      WIKIJS_API_URL: 'http://127.0.0.1:8080',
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
    expect(() => validateEnv({ ...base, LLM_PROVIDER: 'openai-compatible' })).toThrow('LLM_API_URL')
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

  it('生产环境禁止 mock 存储，开发与测试默认仍可使用', () => {
    expect(validateEnv(base)).toMatchObject({ STORAGE_PROVIDER: 'mock', API_RUN_WORKERS: true })
    expect(validateEnv({ ...base, NODE_ENV: 'test' }).STORAGE_PROVIDER).toBe('mock')
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      '生产环境不能使用 mock 存储',
    )
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'production', STORAGE_PROVIDER: 'mock' }),
    ).toThrow('STORAGE_PROVIDER')
    expect(
      validateEnv({ ...base, NODE_ENV: 'production', STORAGE_PROVIDER: 'local' }).STORAGE_PROVIDER,
    ).toBe('local')
  })

  it('API 与 worker 分进程（API_RUN_WORKERS=false）时禁止 mock 存储', () => {
    expect(() => validateEnv({ ...base, API_RUN_WORKERS: 'false' })).toThrow(
      'mock 存储无法在进程间共享媒体',
    )
    expect(
      validateEnv({ ...base, API_RUN_WORKERS: 'false', STORAGE_PROVIDER: 'local' }),
    ).toMatchObject({ API_RUN_WORKERS: false, STORAGE_PROVIDER: 'local' })
  })

  it('ComfyUI 分辨率仅接受节点支持的值，未配置时保持 720P', () => {
    expect(validateEnv(base).COMFYUI_VIDEO_RESOLUTION).toBe('720P')
    expect(
      validateEnv({ ...base, COMFYUI_VIDEO_RESOLUTION: '480P' }).COMFYUI_VIDEO_RESOLUTION,
    ).toBe('480P')
    expect(() => validateEnv({ ...base, COMFYUI_VIDEO_RESOLUTION: '4K' })).toThrow(
      'COMFYUI_VIDEO_RESOLUTION',
    )
  })

  it('产品三视图的超时默认 20 分钟，生图引擎可单独配置，留空沿用 MASTRA_ENGINE', () => {
    const env = validateEnv({ ...base, MASTRA_PRODUCT_VIEW_ENGINE: '' })
    expect(env.PRODUCT_VIEW_TIMEOUT_MS).toBe(1_200_000)
    expect(env.MASTRA_PRODUCT_VIEW_ENGINE).toBeUndefined()
    expect(
      validateEnv({
        ...base,
        PRODUCT_VIEW_TIMEOUT_MS: '60000',
        MASTRA_PRODUCT_VIEW_ENGINE: 'codex',
      }),
    ).toMatchObject({ PRODUCT_VIEW_TIMEOUT_MS: 60_000, MASTRA_PRODUCT_VIEW_ENGINE: 'codex' })
    expect(() => validateEnv({ ...base, PRODUCT_VIEW_TIMEOUT_MS: '0' })).toThrow(
      'PRODUCT_VIEW_TIMEOUT_MS',
    )
    expect(() => validateEnv({ ...base, MASTRA_PRODUCT_VIEW_ENGINE: 'gemini' })).toThrow(
      'MASTRA_PRODUCT_VIEW_ENGINE',
    )
  })
})
