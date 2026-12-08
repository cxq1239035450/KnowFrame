/**
 * @file worker 根模块
 * @description 独立 worker 进程的根模块：不启动 HTTP，只消费队列。
 */
import { Module } from '@nestjs/common'
import { InfraModule } from '@common/modules/infra/infra.module'
import { WorkersModule } from './workers.module'

@Module({
  imports: [InfraModule, WorkersModule],
})
export class WorkerModule {}
