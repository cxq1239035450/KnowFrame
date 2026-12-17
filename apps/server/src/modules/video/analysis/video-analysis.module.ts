/**
 * @file 视频分析子模块
 * @description 封装外部参考/竞品视频与爆款内容拆解分析的 HTTP 接口、任务创建与 bot 校验提交服务，与视频创作和发布子域解耦；对外导出 VideoAnalysisService 与 VideoAnalysisReviewService。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { ReviewerModule } from '@integrations/reviewer/reviewer.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { MediaDeliveryService } from '../studio/media-delivery.service'
import { VideoAnalysesController } from './video-analyses.controller'
import { VideoAnalysisReviewService } from './video-analysis-review.service'
import { VideoAnalysisService } from './video-analysis.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([VideoAnalysisEntity]),
    BullModule.registerQueue({ name: QueueName.VIDEO_ANALYSIS }, { name: QueueName.VIDEO_REVIEW }),
    StorageModule,
    ReviewerModule,
    KnowledgeModule,
    EnterpriseModule,
  ],
  controllers: [VideoAnalysesController],
  providers: [MediaDeliveryService, VideoAnalysisService, VideoAnalysisReviewService],
  exports: [VideoAnalysisService, VideoAnalysisReviewService],
})
export class VideoAnalysisModule {}
