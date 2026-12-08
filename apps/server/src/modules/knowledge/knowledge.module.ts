/**
 * @file 知识库模块
 * @description ② 知识库：入库审批（候选 → Agent 评估 → 人工审批 → 入库）、版本管理、语义检索，以及把归档作品发布到 Wiki（当前无调用方，保留供后续接入）。对外导出入库、入库候选提交、检索、Wiki 任务与首页概览服务，不依赖其他业务模块。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { LlmModule } from '@integrations/llm/llm.module'
import { WikiModule } from '@integrations/wiki/wiki.module'
import { KnowledgeCandidateReviewService } from './candidates/knowledge-candidate-review.service'
import { KnowledgeCandidateService } from './candidates/knowledge-candidate.service'
import { KnowledgeCandidateEntity } from './entities/knowledge-candidate.entity'
import { KnowledgeEntryEntity } from './entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from './entities/knowledge-version.entity'
import { KnowledgeIngestService } from './ingest/knowledge-ingest.service'
import { KnowledgeCandidatesController } from './knowledge-candidates.controller'
import { KnowledgeController } from './knowledge.controller'
import { KnowledgeService } from './knowledge.service'
import { KnowledgeOverviewService } from './overview/knowledge-overview.service'
import { KnowledgeSearchService } from './search/knowledge-search.service'
import { KnowledgeWikiPublishService } from './wiki/knowledge-wiki-publish.service'
import { KnowledgeWikiService } from './wiki/knowledge-wiki.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      KnowledgeEntryEntity,
      KnowledgeVersionEntity,
      KnowledgeCandidateEntity,
    ]),
    BullModule.registerQueue({ name: QueueName.KNOWLEDGE }),
    AgentModule,
    LlmModule,
    WikiModule,
  ],
  controllers: [KnowledgeController, KnowledgeCandidatesController],
  providers: [
    KnowledgeService,
    KnowledgeIngestService,
    KnowledgeCandidateService,
    KnowledgeCandidateReviewService,
    KnowledgeSearchService,
    KnowledgeWikiService,
    KnowledgeWikiPublishService,
    KnowledgeOverviewService,
  ],
  exports: [
    KnowledgeIngestService,
    KnowledgeCandidateService,
    KnowledgeCandidateReviewService,
    KnowledgeSearchService,
    KnowledgeWikiService,
    KnowledgeWikiPublishService,
    KnowledgeOverviewService,
  ],
})
export class KnowledgeModule {}
