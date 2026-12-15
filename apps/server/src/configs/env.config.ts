/**
 * @file 环境变量配置
 * @description 定义并校验全部环境变量（含跨变量约束，如生产环境或 API/worker 分进程时禁止进程内 mock 存储）；提供 Nest ConfigModule 选项，以及不依赖 Nest 容器的加载函数（供入口文件与 TypeORM CLI 使用）。API 与 worker 进程使用同一套校验。
 */
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { ConfigModuleOptions } from '@nestjs/config'
import { parse } from 'dotenv'
import { z } from 'zod'
import { VIDEO_ANALYSIS_MAX_FRAMES } from '@knowframe/shared'
import { WorkspaceKeysSchema } from '@common/workspace/workspace-access'

/** 尚未接入真实服务的能力共用；接入后为该能力单独声明可选值 */
const providerSchema = z.enum(['mock']).default('mock')

/** 空字符串视为未配置，便于在 .env 中留空 */
const optionalString = z
  .string()
  .optional()
  .transform(v => v || undefined)

/** Mastra 中执行 Agent 任务的 CLI */
const mastraEngineSchema = z.enum(['agy', 'codex'])
/** 按能力覆盖 MASTRA_ENGINE，留空时沿用 MASTRA_ENGINE */
const mastraEngineOverride = z.preprocess(
  v => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  mastraEngineSchema.optional(),
)

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    WORKSPACE_ACCESS_KEYS: WorkspaceKeysSchema,
    SERVER_PORT: z.coerce.number().int().positive().default(3100),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5180')
      .transform(v =>
        v
          .split(',')
          .map(s => s.trim())
          .filter(Boolean),
      ),
    /** API 进程是否同时运行队列 worker；生产环境建议关闭并单独启动 worker */
    API_RUN_WORKERS: z.stringbool().default(true),

    DB_HOST: z.string().min(1).default('localhost'),
    DB_PORT: z.coerce.number().int().positive().default(5432),
    DB_USERNAME: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    DB_DATABASE: z.string().min(1),
    DB_LOGGING: z.stringbool().default(false),

    REDIS_HOST: z.string().min(1).default('localhost'),
    REDIS_PORT: z.coerce.number().int().positive().default(6379),
    REDIS_PASSWORD: optionalString,
    REDIS_DB: z.coerce.number().int().min(0).default(0),

    THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),

    AGENT_PROVIDER: z.enum(['mock', 'mastra']).default('mock'),
    /** 大模型：mock 或 OpenAI 兼容接口（/chat/completions 原生 Function Calling 与 /embeddings） */
    LLM_PROVIDER: z.enum(['mock', 'openai-compatible']).default('mock'),
    /** 爬虫：mock、直连 Firecrawl，或经 intel-crawler-hub 统一调度（搜索透传其 Firecrawl，正文由 hub 任务抓取） */
    CRAWLER_PROVIDER: z.enum(['mock', 'firecrawl', 'crawler-hub']).default('mock'),
    TTS_PROVIDER: z.enum(['mock', 'sapi']).default('mock'),
    VIDEO_CLIP_WORKERS: z.coerce.number().int().min(1).max(8).default(1),
    VIDEO_CLIP_MAX_NEW_SECONDS: z.coerce.number().int().min(0).max(40500).optional(),
    VIDEO_WORKSPACE_MAX_NEW_SECONDS: z
      .string()
      .default('{}')
      .transform((raw, ctx) => {
        try {
          return z.record(z.uuid(), z.int().min(0).max(40500)).parse(JSON.parse(raw) as unknown)
        } catch {
          ctx.addIssue({
            code: 'custom',
            message: '请按企业 UUID 配置单次新增生成秒数（JSON 对象）',
          })
          return z.NEVER
        }
      }),
    VIDEO_COMPOSE_BATCH_SIZE: z.coerce.number().int().min(2).max(40).default(20),
    VIDEO_GEN_PROVIDER: optionalString.pipe(z.enum(['comfyui', 'dashscope']).optional()),
    DASHSCOPE_API_KEY: optionalString,
    DASHSCOPE_VIDEO_ENDPOINT: optionalString.pipe(
      z
        .string()
        .regex(/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.maas\.aliyuncs\.com$/)
        .optional(),
    ),
    DASHSCOPE_VIDEO_RESOLUTION: z.enum(['480P', '720P', '1080P']).default('720P'),
    DASHSCOPE_VIDEO_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
    DASHSCOPE_VIDEO_DOWNLOAD_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
    DASHSCOPE_MAX_VIDEO_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(200 * 1024 * 1024),
    COMFYUI_API_URL: optionalString.pipe(z.url().optional()),
    COMFYUI_VIDEO_RESOLUTION: z.enum(['480P', '720P', '1080P']).default('720P'),
    COMFYUI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
    COMFYUI_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).default(5000),
    COMFYUI_GENERATION_TIMEOUT_MS: z.coerce.number().int().positive().default(3_900_000),
    /** 查单或下载连续出现可重试错误时，持续超过该时长（且至少 3 次）才判定本轮失败 */
    VIDEO_GEN_POLL_ERROR_TOLERANCE_MS: z.coerce.number().int().nonnegative().default(600_000),
    COMFYUI_MAX_VIDEO_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(200 * 1024 * 1024),
    /** 成片发布到社媒平台：目前只有 mock（演示用模拟发布与模拟数据） */
    PUBLISHER_PROVIDER: providerSchema,
    STORAGE_PROVIDER: z.enum(['mock', 'local', 'oss']).default('mock'),
    /** bot 校验（评分表）：mock 或 Rakazo */
    REVIEWER_PROVIDER: z.enum(['mock', 'rakazo']).default('mock'),
    /** 按链接下载视频（视频分析、爆款内容自动拆解）：mock（内置样例视频）或 ytdlp（本机 yt-dlp） */
    VIDEO_DOWNLOAD_PROVIDER: z.enum(['mock', 'ytdlp']).default('mock'),

    /** Mastra 服务地址（mastra dev 默认 http://localhost:4111），AGENT_PROVIDER=mastra 时必填 */
    MASTRA_API_URL: optionalString.pipe(z.url().optional()),
    /** Mastra 开启鉴权时填写，作为 Bearer token 发送；本地 mastra dev 留空 */
    MASTRA_API_KEY: optionalString,
    /** 承接 Agent 任务的 Mastra workflow（调用本机 agy CLI） */
    MASTRA_AGY_WORKFLOW_ID: z.string().trim().min(1).default('agy-task'),
    /** 承接 Agent 任务的 Mastra workflow（调用本机 codex CLI） */
    MASTRA_CODEX_WORKFLOW_ID: z.string().trim().min(1).default('codex-task'),
    /** 默认使用的 CLI：agy（Antigravity）或 codex */
    MASTRA_ENGINE: mastraEngineSchema.default('agy'),
    /** 按能力选择 CLI，留空沿用 MASTRA_ENGINE */
    MASTRA_VIDEO_SCRIPT_ENGINE: mastraEngineOverride,
    MASTRA_VIDEO_COMPOSITION_ENGINE: mastraEngineOverride,
    MASTRA_INTEL_ENGINE: mastraEngineOverride,
    MASTRA_VIDEO_ANALYSIS_ENGINE: mastraEngineOverride,
    MASTRA_KNOWLEDGE_ASSESS_ENGINE: mastraEngineOverride,
    MASTRA_INTEL_SOCIAL_ENGINE: mastraEngineOverride,
    MASTRA_PERSONA_ENGINE: mastraEngineOverride,
    MASTRA_INTEL_SUMMARY_ENGINE: mastraEngineOverride,
    MASTRA_ASSISTANT_ENGINE: mastraEngineOverride,
    MASTRA_ENTERPRISE_PROFILE_ENGINE: mastraEngineOverride,
    MASTRA_PRODUCT_VIEW_ENGINE: mastraEngineOverride,
    /** 单次 HTTP 请求的超时时间；workflow 本身的执行时长由各调用方的超时控制 */
    MASTRA_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
    /** 轮询 workflow 运行状态的间隔 */
    MASTRA_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(3_000),

    /** OpenAI 兼容接口地址（如 https://api.openai.com/v1），LLM_PROVIDER=openai-compatible 时必填 */
    LLM_API_URL: optionalString.pipe(z.url().optional()),
    /** 大模型 API Key；本地服务未开启鉴权时留空 */
    LLM_API_KEY: optionalString,
    /** 对话模型，LLM_PROVIDER=openai-compatible 时必填 */
    LLM_CHAT_MODEL: optionalString,
    /** 向量模型；留空时向量化沿用哈希向量（改为真实向量模型后需要重新生成知识库向量） */
    LLM_EMBEDDING_MODEL: optionalString,
    /** 单次大模型 HTTP 请求的超时时间 */
    LLM_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),

    /** Rakazo 服务地址，REVIEWER_PROVIDER=rakazo 时必填 */
    RAKAZO_URL: optionalString.pipe(z.url().optional()),
    /** Rakazo 设置 → API keys 中创建的 key，REVIEWER_PROVIDER=rakazo 时必填 */
    RAKAZO_API_KEY: optionalString,
    /** 各模块校验使用的 bot（名称或 id），需先在 Rakazo 中创建 */
    RAKAZO_INTEL_BOT: z.string().trim().min(1).default('KnowFrame 情报校验'),
    RAKAZO_VIDEO_ANALYSIS_BOT: z.string().trim().min(1).default('KnowFrame 视频分析校验'),
    RAKAZO_VIDEO_SCRIPT_BOT: z.string().trim().min(1).default('KnowFrame 视频生成校验'),
    /** 单次 HTTP 请求的超时时间 */
    RAKAZO_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
    /** 轮询 bot 任务的间隔；每个 key 每分钟最多 60 次请求 */
    RAKAZO_POLL_INTERVAL_MS: z.coerce.number().int().min(1_000).default(5_000),
    /** 单次 bot 校验的最长等待时间 */
    RAKAZO_REVIEW_TIMEOUT_MS: z.coerce.number().int().positive().default(900_000),

    /** 情报采集方式：agent（Mastra Agent 搜索并抓取网页）或 crawler（CRAWLER_PROVIDER 指定的爬虫） */
    INTEL_COLLECTOR: z.enum(['agent', 'crawler']).default('agent'),
    /** Agent 采集的最长等待时间 */
    INTEL_COLLECT_TIMEOUT_MS: z.coerce.number().int().positive().default(900_000),
    /** 每次采集最多返回的资料数 */
    INTEL_MAX_ITEMS: z.coerce.number().int().min(1).max(50).default(10),
    /** 爆款内容：每次采集最多返回的内容数（分摊到各版位） */
    INTEL_SOCIAL_MAX_VIDEOS: z.coerce.number().int().min(1).max(50).default(20),
    /** 爆款内容：Agent 联网采集的最长等待时间 */
    INTEL_SOCIAL_TIMEOUT_MS: z.coerce.number().int().positive().default(1_200_000),
    /** 用户画像：每次推断最多提供给 Agent 的内容数 */
    INTEL_PERSONA_MAX_VIDEOS: z.coerce.number().int().min(1).max(100).default(30),
    /** 用户画像：Agent 推断的最长等待时间 */
    INTEL_PERSONA_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
    /** 爆款规律总结：Agent 总结一个采集批次的最长等待时间 */
    INTEL_SUMMARY_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
    /** 是否开启每日定时采集（按启用中的行业采集配置，各采集一批热点资讯与爆款内容） */
    INTEL_SCHEDULE_ENABLED: z.stringbool().default(false),
    /** 每日定时采集的 cron 表达式 */
    INTEL_SCHEDULE_CRON: z.string().trim().min(1).default('0 8 * * *'),
    /** 每日定时采集使用的时区（IANA 名称），也用于生成按日期去重的幂等键 */
    INTEL_SCHEDULE_TZ: z
      .string()
      .trim()
      .min(1)
      .default('Asia/Shanghai')
      .refine(isValidTimeZone, '不是有效的 IANA 时区'),
    /** 企业画像：Agent 阅读企业官网生成画像的最长等待时间 */
    ENTERPRISE_PROFILE_TIMEOUT_MS: z.coerce.number().int().positive().default(900_000),
    /** Agent 评估入库候选的最长等待时间 */
    KNOWLEDGE_ASSESS_TIMEOUT_MS: z.coerce.number().int().positive().default(300_000),
    /** 是否开启高分候选自动入库（Agent 评估分与 bot 校验分均大于阈值时自动审批通过） */
    KNOWLEDGE_AUTO_APPROVE_ENABLED: z.stringbool().default(false),
    /** 自动入库的分数阈值（严格大于该分才自动入库，默认 90 即 > 90） */
    KNOWLEDGE_AUTO_APPROVE_MIN_SCORE: z.coerce.number().int().min(0).max(100).default(90),
    /** 首页助手的驱动：agent（AGENT_PORT 结构化多步工具循环，默认）或 llm（LLM_PORT 原生 Function Calling） */
    ASSISTANT_DRIVER: z.enum(['agent', 'llm']).default('agent'),
    /** 首页助手：多步工具循环中每次模型调用的最长等待时间 */
    ASSISTANT_REPLY_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
    /** 视频分析：Agent 分析视频的最长等待时间 */
    VIDEO_ANALYSIS_TIMEOUT_MS: z.coerce.number().int().positive().default(900_000),
    /** 生成前审核：视觉 Agent 逐图核验素材的单次最长等待时间，超时后自动重试一次 */
    VIDEO_REVIEW_VISUAL_TIMEOUT_MS: z.coerce.number().int().positive().default(300_000),
    /** 视频分析：按镜头抽帧时至少抽取的关键帧数（镜头太少时按时长均匀补足） */
    VIDEO_ANALYSIS_FRAME_COUNT: z.coerce.number().int().min(1).max(16).default(8),
    /** 视频分析：最多抽取的关键帧数；镜头较多时每个镜头只取一帧，再均匀挑选镜头 */
    VIDEO_ANALYSIS_MAX_FRAMES: z.coerce
      .number()
      .int()
      .min(1)
      .max(VIDEO_ANALYSIS_MAX_FRAMES)
      .default(24),
    /** 视频分析：镜头切换检测阈值（ffmpeg scene 分数，越小越敏感） */
    VIDEO_ANALYSIS_SCENE_THRESHOLD: z.coerce.number().min(0.05).max(0.9).default(0.3),
    /** 按链接下载视频的最长时间 */
    VIDEO_DOWNLOAD_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
    /** yt-dlp 可执行文件，VIDEO_DOWNLOAD_PROVIDER=ytdlp 时使用 */
    YTDLP_PATH: z.string().trim().min(1).default('yt-dlp'),
    /** yt-dlp 使用的 Netscape 格式 cookies 文件；抖音等平台需要登录态时填写 */
    YTDLP_COOKIES_FILE: optionalString,
    /** 视频工作室：写脚本前从知识库检索的条数，0 表示不检索 */
    VIDEO_SCRIPT_KNOWLEDGE_TOP_K: z.coerce.number().int().min(0).max(20).default(5),

    /** 模拟发布：每次发布等待的时长 */
    PUBLISHER_MOCK_DELAY_MS: z.coerce.number().int().min(0).max(600_000).default(4_000),
    /** 模拟发布：按发布记录与提交次数的哈希模拟平台拒绝的比例，0 表示从不失败 */
    PUBLISHER_MOCK_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),

    /** 视频工作室：脚本生成（Agent 读文案/图片写脚本与提示词）的最长等待时间 */
    VIDEO_SCRIPT_TIMEOUT_MS: z.coerce.number().int().positive().default(300_000),
    /** 视频工作室：Agent 生成产品三视图的最长等待时间（本机 agy 生成三张约 8 分钟） */
    PRODUCT_VIEW_TIMEOUT_MS: z.coerce.number().int().positive().default(1_200_000),
    /** 素材拓展：Agent 按脚本分析需要哪些画面参考图的最长等待时间 */
    MATERIAL_PROPOSAL_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
    /** 素材拓展：本机 Agent 生成一张画面参考图的最长等待时间（与三视图同一通道，每张约数分钟） */
    MATERIAL_IMAGE_TIMEOUT_MS: z.coerce.number().int().positive().default(1_200_000),
    /** 是否开启脚本 bot 校验驱动的自动修订 */
    VIDEO_SCRIPT_AUTO_REVISE_ENABLED: z.stringbool().default(false),
    /** 脚本自动修订触发分数线（bot 结论非 pass 或总分低于此分时自动修订） */
    VIDEO_SCRIPT_AUTO_REVISE_MIN_SCORE: z.coerce.number().int().min(0).max(100).default(80),
    /** 单个生成任务最多由 bot 校验自动触发的修订轮数（0 表示不自动修订） */
    VIDEO_SCRIPT_AUTO_REVISE_MAX_ROUNDS: z.coerce.number().int().min(0).max(10).default(2),
    /** 旧版整片渲染器（mock、ffmpeg、remotion），仅保留在 media/ 中，视频生成主链路已改用镜头合成器，不再读取 */
    VIDEO_RENDERER: z.enum(['mock', 'ffmpeg', 'remotion']).default('mock'),
    /** ffmpeg / ffprobe 可执行文件：镜头合成、关键帧抽取与配图补边使用 */
    FFMPEG_PATH: z.string().trim().min(1).default('ffmpeg'),
    FFPROBE_PATH: z.string().trim().min(1).default('ffprobe'),
    /** 镜头合成烧录字幕使用的字体文件，留空时自动查找系统中文字体 */
    VIDEO_FONT_FILE: optionalString,
    /** Remotion 项目目录（相对 apps/server 或绝对路径），VIDEO_RENDERER=remotion 时使用 */
    REMOTION_PROJECT_DIR: z.string().trim().min(1).default('../../tools/remotion-video'),
    /** Remotion 许可证；个人与小团队可用 free-license */
    REMOTION_LICENSE_KEY: z.string().trim().min(1).default('free-license'),
    /** Agent 编写 Remotion 画面代码的最长等待时间 */
    REMOTION_AUTHOR_TIMEOUT_MS: z.coerce.number().int().positive().default(1_200_000),
    /** 单次 Remotion 渲染的最长时间 */
    REMOTION_RENDER_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
    /** 本地存储根目录（相对 apps/server 或绝对路径），STORAGE_PROVIDER=local 时使用 */
    STORAGE_LOCAL_DIR: z.string().trim().min(1).default('storage'),
    OSS_REGION: optionalString,
    OSS_BUCKET: optionalString,
    OSS_ENDPOINT: optionalString.pipe(z.url().optional()),
    OSS_ACCESS_KEY_ID: optionalString,
    OSS_ACCESS_KEY_SECRET: optionalString,
    OSS_STS_TOKEN: optionalString,
    OSS_PREFIX: z.string().trim().default('knowframe'),
    OSS_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
    OSS_SIGNED_URL_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
    OSS_LOCAL_FALLBACK_ENABLED: z.stringbool().default(false),

    /** Firecrawl 服务地址（自部署地址或官方云 https://api.firecrawl.dev），CRAWLER_PROVIDER=firecrawl 时必填 */
    FIRECRAWL_API_URL: optionalString.pipe(z.url().optional()),
    /** 官方云必填；自部署且未开启鉴权时留空 */
    FIRECRAWL_API_KEY: optionalString,
    /** 单次搜索（含抓取结果页正文）的超时时间 */
    FIRECRAWL_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
    /** 单篇正文的最大字符数，超出部分截断 */
    FIRECRAWL_MAX_CONTENT_CHARS: z.coerce.number().int().positive().default(20_000),

    /** intel-crawler-hub 地址，CRAWLER_PROVIDER=crawler-hub 时必填 */
    CRAWLER_HUB_URL: optionalString.pipe(z.url().optional()),
    /** hub 的 API Key（X-API-Key），CRAWLER_PROVIDER=crawler-hub 时必填 */
    CRAWLER_HUB_API_KEY: optionalString,
    /** 单个关键词（搜索 + 抓取正文）的总超时 */
    CRAWLER_HUB_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
    /** 单篇正文的最大字符数，超出部分截断 */
    CRAWLER_HUB_MAX_CONTENT_CHARS: z.coerce.number().int().positive().default(20_000),

    /** Wiki：归档作品发布为 Wiki 页面 */
    WIKI_PROVIDER: z.enum(['mock', 'wikijs']).default('mock'),
    /** 归档作品发布到 Wiki 的路径前缀 */
    WIKI_ARCHIVE_PATH_PREFIX: z
      .string()
      .trim()
      .min(1)
      .default('knowframe/archive')
      .transform(v => v.replace(/^\/+|\/+$/g, '')),
    /** 审核通过后是否把作品发布到 Wiki */
    WIKI_PUBLISH_ENABLED: z.stringbool().default(true),
    /** Wiki.js 服务地址，WIKI_PROVIDER=wikijs 时必填 */
    WIKIJS_API_URL: optionalString.pipe(z.url().optional()),
    /** Wiki.js 后台 管理 → API 访问 中创建的 API Key，WIKI_PROVIDER=wikijs 时必填 */
    WIKIJS_API_KEY: optionalString,
    /** 新建页面与按路径查找页面使用的语言，必须是 Wiki.js 已安装的语言（默认安装 en） */
    WIKIJS_LOCALE: z.string().trim().min(1).default('en'),
    WIKIJS_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_PROVIDER === 'oss') {
      for (const key of [
        'OSS_REGION',
        'OSS_BUCKET',
        'OSS_ACCESS_KEY_ID',
        'OSS_ACCESS_KEY_SECRET',
      ] as const) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'STORAGE_PROVIDER=oss 时必须配置' })
      }
      if (env.OSS_REGION && !/^oss-[a-z0-9-]+$/.test(env.OSS_REGION))
        ctx.addIssue({
          code: 'custom',
          path: ['OSS_REGION'],
          message: '需要 oss-cn-hangzhou 这样的 OSS 区域标识',
        })
      if (env.OSS_BUCKET && !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env.OSS_BUCKET))
        ctx.addIssue({ code: 'custom', path: ['OSS_BUCKET'], message: 'OSS Bucket 名称无效' })
      if (env.OSS_ENDPOINT) {
        const endpoint = new URL(env.OSS_ENDPOINT)
        if (
          endpoint.protocol !== 'https:' ||
          endpoint.username ||
          endpoint.password ||
          endpoint.search ||
          endpoint.hash ||
          endpoint.pathname !== '/' ||
          !/^oss-[a-z0-9-]+\.aliyuncs\.com$/.test(endpoint.hostname)
        )
          ctx.addIssue({
            code: 'custom',
            path: ['OSS_ENDPOINT'],
            message: '必须为不含凭据的 HTTPS OSS 区域端点',
          })
      }
      if (
        env.OSS_PREFIX &&
        env.OSS_PREFIX.split('/').some(
          part =>
            !part ||
            part === '.' ||
            part === '..' ||
            /[\\:]/.test(part) ||
            [...part].some(char => char.charCodeAt(0) < 32),
        )
      )
        ctx.addIssue({
          code: 'custom',
          path: ['OSS_PREFIX'],
          message: '对象前缀不能包含空段、路径跳转或控制字符',
        })
    }
    if (env.VIDEO_GEN_PROVIDER === 'dashscope') {
      for (const key of ['DASHSCOPE_API_KEY', 'DASHSCOPE_VIDEO_ENDPOINT'] as const) {
        if (!env[key]?.trim())
          ctx.addIssue({ code: 'custom', path: [key], message: '百炼视频直连需要配置此项' })
      }
      if (env.STORAGE_PROVIDER === 'mock')
        ctx.addIssue({
          code: 'custom',
          path: ['STORAGE_PROVIDER'],
          message: '百炼视频需要持久化存储，请使用 local 或 oss',
        })
    }
    if (env.VIDEO_GEN_PROVIDER === 'comfyui') {
      if (
        !env.COMFYUI_API_URL ||
        !/^https?:\/\//.test(env.COMFYUI_API_URL) ||
        (env.COMFYUI_API_URL &&
          (new URL(env.COMFYUI_API_URL).username || new URL(env.COMFYUI_API_URL).password))
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['COMFYUI_API_URL'],
          message: 'comfyui 需要不含凭据的 HTTP(S) 地址',
        })
      }
      if (env.STORAGE_PROVIDER === 'mock') {
        ctx.addIssue({
          code: 'custom',
          path: ['STORAGE_PROVIDER'],
          message: 'comfyui 需要持久化存储，请使用 local 或 oss',
        })
      }
    }
    if (env.AGENT_PROVIDER === 'mastra' && !env.MASTRA_API_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['MASTRA_API_URL'],
        message: 'AGENT_PROVIDER=mastra 时必须配置',
      })
    }
    if (env.LLM_PROVIDER === 'openai-compatible') {
      for (const key of ['LLM_API_URL', 'LLM_CHAT_MODEL'] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'LLM_PROVIDER=openai-compatible 时必须配置',
          })
      }
    }
    if (env.REVIEWER_PROVIDER === 'rakazo') {
      for (const key of ['RAKAZO_URL', 'RAKAZO_API_KEY'] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'REVIEWER_PROVIDER=rakazo 时必须配置',
          })
      }
    }
    if (env.CRAWLER_PROVIDER === 'firecrawl' && !env.FIRECRAWL_API_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['FIRECRAWL_API_URL'],
        message: 'CRAWLER_PROVIDER=firecrawl 时必须配置',
      })
    }
    if (env.CRAWLER_PROVIDER === 'crawler-hub') {
      for (const key of ['CRAWLER_HUB_URL', 'CRAWLER_HUB_API_KEY'] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'CRAWLER_PROVIDER=crawler-hub 时必须配置',
          })
      }
    }
    if (env.WIKI_PROVIDER === 'wikijs') {
      for (const key of ['WIKIJS_API_URL', 'WIKIJS_API_KEY'] as const) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'WIKI_PROVIDER=wikijs 时必须配置' })
      }
    }
    // mock 存储只在单个进程内存中：重启即丢失，API 与独立 worker 进程之间也互相看不到对方写入的媒体
    if (env.STORAGE_PROVIDER === 'mock') {
      if (env.NODE_ENV === 'production') {
        ctx.addIssue({
          code: 'custom',
          path: ['STORAGE_PROVIDER'],
          message:
            '生产环境不能使用 mock 存储（媒体只保存在进程内存中，重启即丢失），请使用 local 或 oss',
        })
      }
      if (!env.API_RUN_WORKERS) {
        ctx.addIssue({
          code: 'custom',
          path: ['STORAGE_PROVIDER'],
          message:
            'API_RUN_WORKERS=false 表示 API 与 worker 分进程运行，mock 存储无法在进程间共享媒体，请使用 local（共享目录）或 oss',
        })
      }
    }
  })
export type Env = z.infer<typeof EnvSchema>

/** 环境变量文件，前面的优先级更高 */
export function envFilePaths(): string[] {
  const mode = process.env.NODE_ENV ?? 'development'
  return [`.env.${mode}`, '.env']
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw)
  if (!result.success) {
    throw new Error(`环境变量校验失败：\n${z.prettifyError(result.error)}`)
  }
  return result.data
}

/** 优先级：进程环境变量 > .env.<NODE_ENV> > .env */
export function loadEnv(): Env {
  const fromFiles = [...envFilePaths()].reverse().reduce<Record<string, string>>((acc, file) => {
    const fullPath = join(process.cwd(), file)
    return existsSync(fullPath) ? { ...acc, ...parse(readFileSync(fullPath)) } : acc
  }, {})
  return validateEnv({ ...fromFiles, ...process.env })
}

export const configModuleOptions: ConfigModuleOptions = {
  isGlobal: true,
  cache: true,
  envFilePath: envFilePaths(),
  validate: validateEnv,
}
