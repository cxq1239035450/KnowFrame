/**
 * @file API 进程入口
 * @description 创建 HTTP 应用，配置接口前缀、分镜 JSON 解析、CORS、Swagger 与优雅停机后监听端口。
 */
import 'reflect-metadata'
import { Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { API_PREFIX } from '@configs/app.constants'
import type { Env } from '@configs/env.config'
import { SWAGGER_PATH, setupSwagger } from '@configs/swagger.config'
import { configureVideoBodyParser } from '@configs/video-body-parser.config'
import { AppModule } from './app.module'

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule)
  const config = app.get<ConfigService<Env, true>>(ConfigService)

  app.setGlobalPrefix(API_PREFIX)
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }), credentials: true })
  configureVideoBodyParser(app)
  app.enableShutdownHooks()
  setupSwagger(app)

  const port = config.get('SERVER_PORT', { infer: true })
  await app.listen(port)
  Logger.log(
    `API 已启动：http://localhost:${port}/${API_PREFIX}，文档：http://localhost:${port}/${SWAGGER_PATH}`,
    'Bootstrap',
  )
}

void bootstrap()
