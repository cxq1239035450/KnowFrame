/**
 * @file 情报模块
 * @description ① 情报中心：采集行业、竞品、参考内容，清洗、去重、溯源标注后写入知识库。对外导出情报服务与采集执行服务。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { CrawlerModule } from '@integrations/crawler/crawler.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { IntelCollectorService } from './collectors/intel-collector.service'
import { IntelItemEntity } from './entities/intel-item.entity'
import { IntelCollectService } from './intel-collect.service'
import { IntelController } from './intel.controller'
import { IntelService } from './intel.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([IntelItemEntity]),
    BullModule.registerQueue({ name: QueueName.INTEL }),
    CrawlerModule,
    KnowledgeModule,
  ],
  controllers: [IntelController],
  providers: [IntelService, IntelCollectorService, IntelCollectService],
  exports: [IntelService, IntelCollectService],
})
export class IntelModule {}
