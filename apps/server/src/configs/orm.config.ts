/**
 * @file TypeORM 连接配置
 * @description 根据环境变量生成 PostgreSQL 连接选项；实体与迁移按目录约定自动发现，Nest 应用与 TypeORM CLI 共用。
 */
import { join } from 'path'
import type { DataSourceOptions } from 'typeorm'
import type { Env } from './env.config'
import { SnakeNamingStrategy } from './snake-naming.strategy'

type DbEnv = Pick<Env, 'DB_HOST' | 'DB_PORT' | 'DB_USERNAME' | 'DB_PASSWORD' | 'DB_DATABASE' | 'DB_LOGGING'>

/** glob 在 Windows 下需要正斜杠 */
const toGlob = (...segments: string[]): string => join(...segments).replace(/\\/g, '/')

export function buildOrmOptions(env: DbEnv): DataSourceOptions {
  return {
    type: 'postgres',
    host: env.DB_HOST,
    port: env.DB_PORT,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,
    entities: [toGlob(__dirname, '../modules/**/entities/*.entity.{ts,js}')],
    migrations: [toGlob(__dirname, '../migrations/*.{ts,js}')],
    namingStrategy: new SnakeNamingStrategy(),
    // PostgreSQL 13+ 内置 gen_random_uuid()，无需额外安装 uuid-ossp
    uuidExtension: 'pgcrypto',
    // 表结构只通过迁移变更，任何环境都不自动同步
    synchronize: false,
    logging: env.DB_LOGGING,
  }
}
