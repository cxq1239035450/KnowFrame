/**
 * @file 知识库 worker 模块
 * @description 注册 knowledge 队列处理器（Wiki 发布、入库候选评估）；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。候选评估的执行服务只在这里提供，不从 KnowledgeModule 导出。
 */
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AgentModule } from '@integrations/agent/agent.module'
import { KnowledgeCandidateAssessService } from './candidates/knowledge-candidate-assess.service'
import { KnowledgeCandidateEntity } from './entities/knowledge-candidate.entity'
import { KnowledgeModule } from './knowledge.module'
import { KnowledgeProcessor } from './knowledge.processor'

@Module({
  imports: [KnowledgeModule, TypeOrmModule.forFeature([KnowledgeCandidateEntity]), AgentModule],
  providers: [KnowledgeCandidateAssessService, KnowledgeProcessor],
})
export class KnowledgeWorkerModule {}
