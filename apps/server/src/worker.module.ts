/**
 * @file worker 根模块
 * @description 独立 worker 进程的根模块：不启动 HTTP，只消费队列。引入编排模块，使处理器发出的领域事件在本进程内推进任务状态。
 */
import { Module } from '@nestjs/common'
import { InfraModule } from '@common/modules/infra/infra.module'
import { OrchestrationModule } from '@modules/orchestration/orchestration.module'
import { WorkersModule } from './workers.module'

@Module({
  imports: [InfraModule, OrchestrationModule, WorkersModule],
})
export class WorkerModule {}
