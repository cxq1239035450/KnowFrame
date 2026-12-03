/**
 * @file 知识库模块
 * @description ② 知识库：资料入库、版本管理与语义检索。对外导出入库服务与检索服务，不依赖其他业务模块。
 */
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { LlmModule } from '@integrations/llm/llm.module'
import { KnowledgeEntryEntity } from './entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from './entities/knowledge-version.entity'
import { KnowledgeIngestService } from './ingest/knowledge-ingest.service'
import { KnowledgeController } from './knowledge.controller'
import { KnowledgeService } from './knowledge.service'
import { KnowledgeSearchService } from './search/knowledge-search.service'

@Module({
  imports: [TypeOrmModule.forFeature([KnowledgeEntryEntity, KnowledgeVersionEntity]), LlmModule],
  controllers: [KnowledgeController],
  providers: [KnowledgeService, KnowledgeIngestService, KnowledgeSearchService],
  exports: [KnowledgeIngestService, KnowledgeSearchService],
})
export class KnowledgeModule {}
