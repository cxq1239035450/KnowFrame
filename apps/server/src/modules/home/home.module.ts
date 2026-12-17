/**
 * @file 首页模块
 * @description 首页：汇总情报中心、知识库与视频模块导出的概览服务生成数据看板（核心数字、待处理事项、最近动态、近 7 天趋势、Bot 评分表健康度与入库双审一致性统计）与顶部通知铃铛的后台任务动态（运行中与最近结束的任务），并提供与 Agent 的多会话对话（首页会话、视频生成任务的创作助手会话与新建脚本会话；新建脚本会话的工具只整理脚本要点与创意方向，不创建任务）：回答经 assistant 队列异步执行，由后端控制的多步工具循环调用各模块导出的服务（只读查询自动执行、草稿修改只登记提案、L1 低风险任务直接执行、L2 高影响操作只生成待确认单），待确认单可在此确认或取消，提案的处理结果在此记录。只依赖其他模块导出的服务；不对外导出服务。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { IntelModule } from '@modules/intel/intel.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoModule } from '@modules/video/video.module'
import { AssistantConversationsController } from './assistant/assistant-conversations.controller'
import { AssistantMessagesController } from './assistant/assistant-messages.controller'
import { AssistantProposalService } from './assistant/assistant-proposal.service'
import { AssistantToolConfirmService } from './assistant/assistant-tool-confirm.service'
import { AssistantVideoBriefService } from './assistant/video-brief.service'
import { AssistantService } from './assistant/assistant.service'
import { DashboardController } from './dashboard/dashboard.controller'
import { DashboardService } from './dashboard/dashboard.service'
import { AssistantConversationEntity } from './entities/assistant-conversation.entity'
import { AssistantMessageEntity } from './entities/assistant-message.entity'
import { TaskActivitiesController } from './tasks/task-activities.controller'
import { TaskActivityService } from './tasks/task-activity.service'
import { HomeToolRegistry } from './tools/home-tool.registry'

@Module({
  imports: [
    TypeOrmModule.forFeature([AssistantConversationEntity, AssistantMessageEntity]),
    BullModule.registerQueue({ name: QueueName.ASSISTANT }),
    IntelModule,
    KnowledgeModule,
    VideoModule,
  ],
  controllers: [
    DashboardController,
    TaskActivitiesController,
    AssistantConversationsController,
    AssistantMessagesController,
  ],
  providers: [
    DashboardService,
    TaskActivityService,
    AssistantService,
    HomeToolRegistry,
    AssistantToolConfirmService,
    AssistantProposalService,
    AssistantVideoBriefService,
  ],
})
export class HomeModule {}
