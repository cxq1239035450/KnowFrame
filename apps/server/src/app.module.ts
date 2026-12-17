/**
 * @file 应用根模块
 * @description API 进程的根模块，注册基础设施、企业工作空间、限流、健康检查、Agent 记录查询、六个业务模块以及全局校验管道、响应拦截器、异常过滤器与中间件。
 */
import { AgentTraceModule } from '@modules/agent-trace/agent-trace.module'
import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common'
import { ConditionalModule, ConfigService } from '@nestjs/config'
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { ZodValidationPipe } from 'nestjs-zod'
import { EnvSchema, type Env } from '@configs/env.config'
import { AllExceptionFilter } from '@filters/all-exception.filter'
import { TransformInterceptor } from '@interceptors/transform.interceptor'
import { LoggerMiddleware } from '@middlewares/logger.middleware'
import { RequestIdMiddleware } from '@middlewares/request-id.middleware'
import { AssetModule } from '@modules/asset/asset.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { HomeModule } from '@modules/home/home.module'
import { IntelModule } from '@modules/intel/intel.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoModule } from '@modules/video/video.module'
import { HealthModule } from '@common/modules/health/health.module'
import { InfraModule } from '@common/modules/infra/infra.module'
import { WorkspaceInterceptor } from '@common/workspace/workspace.interceptor'
import { WorkspacesController } from '@common/workspace/workspaces.controller'
import { WorkersModule } from './workers.module'

@Module({
  imports: [
    InfraModule,
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        {
          ttl: config.get('THROTTLE_TTL_MS', { infer: true }),
          limit: config.get('THROTTLE_LIMIT', { infer: true }),
        },
      ],
    }),
    HealthModule,
    AgentTraceModule,
    IntelModule,
    KnowledgeModule,
    VideoModule,
    HomeModule,
    EnterpriseModule,
    AssetModule,
    ConditionalModule.registerWhen(WorkersModule, env =>
      EnvSchema.shape.API_RUN_WORKERS.parse(env.API_RUN_WORKERS),
    ),
  ],
  controllers: [WorkspacesController],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: WorkspaceInterceptor },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware, LoggerMiddleware).forRoutes('{*splat}')
  }
}
