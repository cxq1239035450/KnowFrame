/**
 * @file 编排模块
 * @description ④ 任务编排：需求拆解、状态机调度、审核与返工。唯一可以依赖情报、知识库、视频三个业务模块的模块。
 */
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AgentModule } from '@integrations/agent/agent.module'
import { IntelModule } from '@modules/intel/intel.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoModule } from '@modules/video/video.module'
import { TaskReviewEntity } from './entities/task-review.entity'
import { TaskEntity } from './entities/task.entity'
import { IntakeService } from './intake/intake.service'
import { TaskFlowListener } from './listeners/task-flow.listener'
import { OrchestrationController } from './orchestration.controller'
import { OrchestrationService } from './orchestration.service'
import { ReviewService } from './review/review.service'
import { TaskSchedulerService } from './scheduler/task-scheduler.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity, TaskReviewEntity]),
    AgentModule,
    IntelModule,
    KnowledgeModule,
    VideoModule,
  ],
  controllers: [OrchestrationController],
  providers: [OrchestrationService, IntakeService, TaskSchedulerService, ReviewService, TaskFlowListener],
})
export class OrchestrationModule {}
