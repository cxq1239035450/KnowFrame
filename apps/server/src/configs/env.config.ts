/**
 * @file 环境变量配置
 * @description 定义并校验全部环境变量；提供 Nest ConfigModule 选项，以及不依赖 Nest 容器的加载函数（供入口文件与 TypeORM CLI 使用）。
 */
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { ConfigModuleOptions } from '@nestjs/config'
import { parse } from 'dotenv'
import { z } from 'zod'

/** 外部能力适配器，新增适配器时在此追加可选值 */
const providerSchema = z.enum(['mock']).default('mock')

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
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
  REDIS_PASSWORD: z
    .string()
    .optional()
    .transform(v => v || undefined),
  REDIS_DB: z.coerce.number().int().min(0).default(0),

  THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),

  /** 审核打回的最大返工轮数，超过后转人工 */
  MAX_REWORK_ROUNDS: z.coerce.number().int().min(0).default(3),

  AGENT_PROVIDER: providerSchema,
  LLM_PROVIDER: providerSchema,
  CRAWLER_PROVIDER: providerSchema,
  TTS_PROVIDER: providerSchema,
  VIDEO_GEN_PROVIDER: providerSchema,
  STORAGE_PROVIDER: providerSchema,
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
