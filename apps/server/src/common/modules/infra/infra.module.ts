/**
 * @file 基础设施模块
 * @description 统一注册配置、工作空间目录与隔离数据源、Agent 记录写入、BullMQ 与进程内事件总线，供 API 与 worker 共用。
 */
import { BullModule } from '@nestjs/bullmq'
import { Global, Module, type OnModuleInit } from '@nestjs/common'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { WorkspaceDataSource } from '@common/workspace/workspace-data-source'
import { WorkspaceDirectoryService } from '@common/workspace/workspace-directory'
import { configureWorkspaceMediaSecret } from '@common/workspace/workspace-media'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { EventEmitterModule } from '@nestjs/event-emitter'
import { TypeOrmModule } from '@nestjs/typeorm'
import { configModuleOptions, type Env } from '@configs/env.config'
import { buildOrmOptions } from '@configs/orm.config'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'

type AppConfig = ConfigService<Env, true>

@Global()
@Module({
  providers: [WorkspaceDirectoryService, AgentTraceService],
  exports: [WorkspaceDirectoryService, AgentTraceService],
  imports: [
    ConfigModule.forRoot(configModuleOptions),
    TypeOrmModule.forRootAsync({
      dataSourceFactory: async options => {
        if (!options) throw new Error('缺少数据库连接配置')
        return new WorkspaceDataSource(options)
      },
      inject: [ConfigService],
      useFactory: (config: AppConfig) =>
        buildOrmOptions({
          DB_HOST: config.get('DB_HOST', { infer: true }),
          DB_PORT: config.get('DB_PORT', { infer: true }),
          DB_USERNAME: config.get('DB_USERNAME', { infer: true }),
          DB_PASSWORD: config.get('DB_PASSWORD', { infer: true }),
          DB_DATABASE: config.get('DB_DATABASE', { infer: true }),
          DB_LOGGING: config.get('DB_LOGGING', { infer: true }),
        }),
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: AppConfig) => ({
        connection: {
          host: config.get('REDIS_HOST', { infer: true }),
          port: config.get('REDIS_PORT', { infer: true }),
          password: config.get('REDIS_PASSWORD', { infer: true }),
          db: config.get('REDIS_DB', { infer: true }),
        },
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    }),
    // 领域事件只在进程内传递；跨进程的异步工作一律走队列
    EventEmitterModule.forRoot(),
  ],
})
export class InfraModule implements OnModuleInit {
  constructor(private readonly config: ConfigService<Env, true>) {}

  onModuleInit(): void {
    configureWorkspaceMediaSecret(this.config.get('WORKSPACE_MEDIA_SECRET', { infer: true }))
  }
}
