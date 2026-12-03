/**
 * @file 健康检查模块
 * @description 提供数据库与 Redis 的连通性检查接口。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { QueueName } from '@enums/queue.enum'
import { HealthController } from './health.controller'

@Module({
  // 复用 intel 队列的 Redis 连接做连通性检查
  imports: [BullModule.registerQueue({ name: QueueName.INTEL })],
  controllers: [HealthController],
})
export class HealthModule {}
