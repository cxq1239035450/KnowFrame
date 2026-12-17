/**
 * @file 首页 worker 模块
 * @description 注册 assistant 队列的处理器；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。回答执行服务只在这里提供；看板服务、对话工具注册表、待确认单确认服务、提案服务与新建脚本要点服务在 API 与 worker 中各自提供实例（回答时需要读取看板、调用工具、写入脚本要点、处理“确认执行”回复并让旧提案失效）。按 ASSISTANT_DRIVER 使用 agent 或 llm 接入能力驱动工具循环。脚本跟进服务订阅视频模块的 video.script.settled 事件（只在执行脚本与校验的 worker 进程内发布），爆款内容自动拆解派发服务订阅情报模块的 intel.social.collected 事件（只在执行采集的 worker 进程内发布），因此都只在这里注册。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { LlmModule } from '@integrations/llm/llm.module'
import { IntelModule } from '@modules/intel/intel.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoModule } from '@modules/video/video.module'
import { AssistantReplyService } from './assistant/assistant-reply.service'
import { AssistantScriptFollowUpService } from './assistant/assistant-script-follow-up.service'
import { AssistantProposalService } from './assistant/assistant-proposal.service'
import { AssistantToolConfirmService } from './assistant/assistant-tool-confirm.service'
import { AssistantVideoBriefService } from './assistant/video-brief.service'
import { AssistantProcessor } from './assistant/assistant.processor'
import { SocialBreakdownDispatchService } from './automation/social-breakdown-dispatch.service'
import { DashboardService } from './dashboard/dashboard.service'
import { AssistantConversationEntity } from './entities/assistant-conversation.entity'
import { AssistantMessageEntity } from './entities/assistant-message.entity'
import { HomeToolRegistry } from './tools/home-tool.registry'

@Module({
  imports: [
    TypeOrmModule.forFeature([AssistantConversationEntity, AssistantMessageEntity]),
    BullModule.registerQueue({ name: QueueName.ASSISTANT }),
    AgentModule,
    LlmModule,
    IntelModule,
    KnowledgeModule,
    VideoModule,
  ],
  providers: [
    DashboardService,
    HomeToolRegistry,
    AssistantToolConfirmService,
    AssistantProposalService,
    AssistantVideoBriefService,
    AssistantReplyService,
    AssistantProcessor,
    AssistantScriptFollowUpService,
    SocialBreakdownDispatchService,
  ],
})
export class HomeWorkerModule {}
