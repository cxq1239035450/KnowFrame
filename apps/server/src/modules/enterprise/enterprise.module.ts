/**
 * @file 企业画像模块
 * @description ⑤ 企业画像：由 Agent 阅读企业官网生成可人工编辑的企业画像，可提交入库审批；企业画像查询服务供情报与视频模块解析提示词所需的画像内容。依赖知识库模块的入库审批服务与 Agent 接入层，不再依赖情报、视频或视频下载模块。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { EnterpriseProfilesController } from './enterprise-profiles.controller'
import { EnterpriseProfileEntity } from './entities/enterprise-profile.entity'
import { EnterpriseProfileQueryService } from './profiles/enterprise-profile-query.service'
import { EnterpriseProfileService } from './profiles/enterprise-profile.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([EnterpriseProfileEntity]),
    BullModule.registerQueue({ name: QueueName.ENTERPRISE }),
    AgentModule,
    KnowledgeModule,
  ],
  controllers: [EnterpriseProfilesController],
  providers: [EnterpriseProfileService, EnterpriseProfileQueryService],
  exports: [EnterpriseProfileQueryService],
})
export class EnterpriseModule {}
