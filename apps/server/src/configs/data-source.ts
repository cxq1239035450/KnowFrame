/**
 * @file TypeORM CLI 数据源
 * @description 供 migration:generate / migration:run 等命令使用；CLI 不经过 Nest 容器，因此单独加载环境变量。
 */
import 'reflect-metadata'
import { DataSource } from 'typeorm'
import { loadEnv } from './env.config'
import { buildOrmOptions } from './orm.config'

export default new DataSource(buildOrmOptions(loadEnv()))
