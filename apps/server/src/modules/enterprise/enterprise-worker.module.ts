/**
 * @file 企业画像 worker 模块
 * @description 注册 enterprise 队列的画像生成处理器及其直接依赖；只在 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入，不注册其他模块的处理器或事件订阅。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { EnterpriseProfileEntity } from './entities/enterprise-profile.entity'
import { EnterpriseProcessor } from './enterprise.processor'
import { EnterpriseProfileService } from './profiles/enterprise-profile.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([EnterpriseProfileEntity]),
    BullModule.registerQueue({ name: QueueName.ENTERPRISE }),
    AgentModule,
    KnowledgeModule,
  ],
  providers: [EnterpriseProcessor, EnterpriseProfileService],
})
export class EnterpriseWorkerModule {}
