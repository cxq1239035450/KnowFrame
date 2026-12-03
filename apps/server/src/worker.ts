/**
 * @file worker 进程入口
 * @description 以无 HTTP 的应用上下文启动队列消费者；生产环境与 API 进程分开部署，并把 API 的 API_RUN_WORKERS 设为 false。
 */
import 'reflect-metadata'
import { Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { WorkerModule } from './worker.module'

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule)
  app.enableShutdownHooks()
  Logger.log('worker 已启动，开始消费队列', 'Bootstrap')
}

void bootstrap()
