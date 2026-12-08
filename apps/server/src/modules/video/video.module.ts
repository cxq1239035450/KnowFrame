/**
 * @file 视频模块
 * @description ③ 生成视频：视频工作室（素材 → 检索知识库 → Agent 写脚本 → bot 校验脚本 → 渲染成片 → 5 维度评分）、视频分析（上传参考/竞品视频 → Agent 分析关键帧 → bot 校验 → 提交入库审批）与成片发布（发布到社媒投放位置、同步视频数据与趋势）。业务依赖只有知识库模块导出的检索与入库候选服务；对外导出首页概览服务，以及供首页对话工具调用的视频生成与成片发布服务。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { PublisherModule } from '@integrations/publisher/publisher.module'
import { ReviewerModule } from '@integrations/reviewer/reviewer.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysesController } from './analysis/video-analyses.controller'
import { VideoAnalysisReviewService } from './analysis/video-analysis-review.service'
import { VideoAnalysisService } from './analysis/video-analysis.service'
import { VideoAnalysisEntity } from './entities/video-analysis.entity'
import { VideoGenerationEntity } from './entities/video-generation.entity'
import { VideoPublicationSnapshotEntity } from './entities/video-publication-snapshot.entity'
import { VideoPublicationEntity } from './entities/video-publication.entity'
import { VideoRatingEntity } from './entities/video-rating.entity'
import { VideoRenderEntity } from './entities/video-render.entity'
import { VideoMediaModule } from './media/video-media.module'
import { VideoOverviewService } from './overview/video-overview.service'
import { VideoPublicationMetricsService } from './publish/video-publication-metrics.service'
import { VideoPublicationService } from './publish/video-publication.service'
import { VideoPublicationsController } from './publish/video-publications.controller'
import { VideoGenerationService } from './studio/video-generation.service'
import { VideoGenerationsController } from './studio/video-generations.controller'
import { VideoRatingService } from './studio/video-rating.service'
import { VideoRatingsController } from './studio/video-ratings.controller'
import { VideoRendersController } from './studio/video-renders.controller'
import { VideoScriptReviewService } from './studio/video-script-review.service'
import { VideoStudioController } from './studio/video-studio.controller'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      VideoGenerationEntity,
      VideoRenderEntity,
      VideoRatingEntity,
      VideoAnalysisEntity,
      VideoPublicationEntity,
      VideoPublicationSnapshotEntity,
    ]),
    BullModule.registerQueue(
      { name: QueueName.VIDEO_STUDIO },
      { name: QueueName.VIDEO_ANALYSIS },
      { name: QueueName.VIDEO_REVIEW },
      { name: QueueName.VIDEO_PUBLISH },
    ),
    StorageModule,
    AgentModule,
    ReviewerModule,
    KnowledgeModule,
    VideoMediaModule,
    PublisherModule,
  ],
  controllers: [
    VideoStudioController,
    VideoGenerationsController,
    VideoRendersController,
    VideoRatingsController,
    VideoAnalysesController,
    VideoPublicationsController,
  ],
  providers: [
    VideoGenerationService,
    VideoRatingService,
    VideoScriptReviewService,
    VideoAnalysisService,
    VideoAnalysisReviewService,
    VideoPublicationService,
    VideoPublicationMetricsService,
    VideoOverviewService,
  ],
  exports: [VideoOverviewService, VideoGenerationService, VideoPublicationService],
})
export class VideoModule {}
