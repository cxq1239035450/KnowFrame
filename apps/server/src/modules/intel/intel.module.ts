/**
 * @file 情报模块
 * @description ① 情报中心：按采集批次采集热点资讯（行业动态，Agent 或爬虫），清洗、去重、溯源标注后保存，由 bot 校验生成评分表，再把新资料提交为知识库的入库候选（经 Agent 评估与人工审批后才入库）；维护行业采集配置（关键词、Hashtag、版位、市场与语言），可由企业画像生成配置建议并创建配置；由 Agent 按版位采集各社媒平台的爆款内容，采集后总结批次的爆款规律、校验后推断分版位用户画像，均提交入库审批；可按启用中配置各自的频率、执行时间与采集内容定时采集。对外导出采集执行服务、校验服务、用户画像服务、爆款规律总结服务与首页概览服务，以及供首页对话工具调用的情报资料、采集批次、爆款内容与行业采集配置服务。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { CrawlerModule } from '@integrations/crawler/crawler.module'
import { ReviewerModule } from '@integrations/reviewer/reviewer.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { IntelCollectionService } from './collections/intel-collection.service'
import { IntelCollectorService } from './collectors/intel-collector.service'
import { AudiencePersonasController } from './audience-personas.controller'
import { IntelAudiencePersonaEntity } from './entities/intel-audience-persona.entity'
import { IntelCollectionEntity } from './entities/intel-collection.entity'
import { IntelItemEntity } from './entities/intel-item.entity'
import { IntelSocialVideoEntity } from './entities/intel-social-video.entity'
import { IntelTopicEntity } from './entities/intel-topic.entity'
import { IntelCollectService } from './intel-collect.service'
import { IntelCollectionsController } from './intel-collections.controller'
import { IntelScheduleController } from './intel-schedule.controller'
import { IntelTopicsController } from './intel-topics.controller'
import { IntelController } from './intel.controller'
import { IntelService } from './intel.service'
import { IntelOverviewService } from './overview/intel-overview.service'
import { AudiencePersonaService } from './personas/audience-persona.service'
import { IntelReviewService } from './review/intel-review.service'
import { IntelScheduleService } from './schedule/intel-schedule.service'
import { SocialCollectService } from './social/social-collect.service'
import { SocialVideoService } from './social/social-video.service'
import { SocialVideosController } from './social-videos.controller'
import { TrendSummaryService } from './summaries/trend-summary.service'
import { IntelTopicService } from './topics/intel-topic.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      IntelItemEntity,
      IntelCollectionEntity,
      IntelTopicEntity,
      IntelSocialVideoEntity,
      IntelAudiencePersonaEntity,
    ]),
    BullModule.registerQueue({ name: QueueName.INTEL }),
    AgentModule,
    CrawlerModule,
    ReviewerModule,
    EnterpriseModule,
    KnowledgeModule,
  ],
  controllers: [
    IntelController,
    IntelCollectionsController,
    IntelTopicsController,
    SocialVideosController,
    AudiencePersonasController,
    IntelScheduleController,
  ],
  providers: [
    IntelService,
    IntelCollectionService,
    IntelCollectorService,
    IntelCollectService,
    IntelReviewService,
    SocialCollectService,
    SocialVideoService,
    IntelTopicService,
    AudiencePersonaService,
    IntelScheduleService,
    TrendSummaryService,
    IntelOverviewService,
  ],
  exports: [
    IntelService,
    IntelCollectionService,
    SocialVideoService,
    IntelTopicService,
    IntelCollectService,
    IntelReviewService,
    AudiencePersonaService,
    IntelScheduleService,
    TrendSummaryService,
    IntelOverviewService,
  ],
})
export class IntelModule {}
