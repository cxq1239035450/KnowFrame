/**
 * @file 视频模块
 * @description 注册视频工作室脚本、素材核验、生成前审核、镜头、剪辑与发布服务，保留历史评分接口。视频分析与工作室共用接入层，后台任务由 worker 模块处理。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { PublisherModule } from '@integrations/publisher/publisher.module'
import { ReviewerModule } from '@integrations/reviewer/reviewer.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysesController } from './analysis/video-analyses.controller'
import { VideoAnalysisReviewService } from './analysis/video-analysis-review.service'
import { VideoAnalysisService } from './analysis/video-analysis.service'
import { VideoAnalysisEntity } from './entities/video-analysis.entity'
import { VideoGenerationEntity } from './entities/video-generation.entity'
import { VideoClipEntity } from './entities/video-clip.entity'
import { VideoGenModule } from '@integrations/video-gen/video-gen.module'
import { VideoPublicationSnapshotEntity } from './entities/video-publication-snapshot.entity'
import { VideoPublicationEntity } from './entities/video-publication.entity'
import { VideoRatingEntity } from './entities/video-rating.entity'
import { VideoRenderEntity } from './entities/video-render.entity'
import { ClipComposeModule } from './compose/clip-compose.module'
import { VideoOverviewService } from './overview/video-overview.service'
import { VideoPublicationMetricsService } from './publish/video-publication-metrics.service'
import { VideoPublicationService } from './publish/video-publication.service'
import { VideoPublicationsController } from './publish/video-publications.controller'
import { MediaDeliveryService } from './studio/media-delivery.service'
import { VideoGenerationService } from './studio/video-generation.service'
import { VideoGenerationsController } from './studio/video-generations.controller'
import { VideoRatingService } from './studio/video-rating.service'
import { VideoRatingsController } from './studio/video-ratings.controller'
import { VideoRendersController } from './studio/video-renders.controller'
import { VideoScriptReviewService } from './studio/video-script-review.service'
import { VideoReviewAssetsService } from './studio/video-review-assets.service'
import { VideoStudioController } from './studio/video-studio.controller'
import { VideoClipService } from './clips/video-clip.service'
import { VideoClipsController } from './clips/video-clips.controller'
import { VideoProductViewEntity } from './entities/video-product-view.entity'
import { VideoReferenceImageEntity } from './entities/video-reference-image.entity'
import { ProductViewService } from './views/product-view.service'
import { ProductViewsController } from './views/product-views.controller'
import { ReferenceImageService } from './references/reference-image.service'
import { ReferenceImagesController } from './references/reference-images.controller'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      VideoGenerationEntity,
      VideoClipEntity,
      VideoProductViewEntity,
      VideoReferenceImageEntity,
      VideoRenderEntity,
      VideoRatingEntity,
      VideoAnalysisEntity,
      VideoPublicationEntity,
      VideoPublicationSnapshotEntity,
    ]),
    BullModule.registerQueue(
      { name: QueueName.VIDEO_STUDIO },
      { name: QueueName.VIDEO_CLIPS },
      { name: QueueName.VIDEO_PRODUCT_VIEWS },
      { name: QueueName.VIDEO_ANALYSIS },
      { name: QueueName.VIDEO_REVIEW },
      { name: QueueName.VIDEO_PUBLISH },
    ),
    StorageModule,
    VideoGenModule,
    AgentModule,
    ReviewerModule,
    KnowledgeModule,
    EnterpriseModule,
    ClipComposeModule,
    PublisherModule,
  ],
  controllers: [
    VideoStudioController,
    VideoClipsController,
    VideoGenerationsController,
    ProductViewsController,
    ReferenceImagesController,
    VideoRendersController,
    VideoRatingsController,
    VideoAnalysesController,
    VideoPublicationsController,
  ],
  providers: [
    MediaDeliveryService,
    VideoClipService,
    ProductViewService,
    ReferenceImageService,
    VideoGenerationService,
    VideoRatingService,
    VideoScriptReviewService,
    VideoReviewAssetsService,
    VideoAnalysisService,
    VideoAnalysisReviewService,
    VideoPublicationService,
    VideoPublicationMetricsService,
    VideoOverviewService,
  ],
  exports: [
    VideoClipService,
    ProductViewService,
    ReferenceImageService,
    VideoOverviewService,
    VideoGenerationService,
    VideoPublicationService,
    VideoAnalysisService,
  ],
})
export class VideoModule {}
