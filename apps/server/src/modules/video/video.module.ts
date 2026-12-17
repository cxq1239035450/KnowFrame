/**
 * @file 视频模块
 * @description 注册视频工作室脚本、草稿保存与历史版本（历史版本服务同时导出给 worker 中写草稿的任务）、创作助手草稿查询（导出给首页对话工具，只读，图片以别名出现）、参考图（可从素材库添加或存入素材库）、选用角色卡（写脚本时读取设定并自动绑定角色主图）、素材拓展（Agent 分析需求、确认后生成 AI 参考图）、素材核验、生成前审核、审核建议处理标记与审核经验整理、镜头、剪辑与发布服务，保留历史评分接口。视频分析与工作室共用接入层，后台任务由 worker 模块处理。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { PublisherModule } from '@integrations/publisher/publisher.module'
import { ReviewerModule } from '@integrations/reviewer/reviewer.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { AssetModule } from '@modules/asset/asset.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysesController } from './analysis/video-analyses.controller'
import { VideoAnalysisReviewService } from './analysis/video-analysis-review.service'
import { VideoAnalysisService } from './analysis/video-analysis.service'
import { VideoAnalysisEntity } from './entities/video-analysis.entity'
import { VideoGenerationEntity } from './entities/video-generation.entity'
import { VideoDraftRevisionEntity } from './entities/video-draft-revision.entity'
import { VideoClipEntity } from './entities/video-clip.entity'
import { VideoGenModule } from '@integrations/video-gen/video-gen.module'
import { VideoPublicationSnapshotEntity } from './entities/video-publication-snapshot.entity'
import { VideoPublicationEntity } from './entities/video-publication.entity'
import { VideoRatingEntity } from './entities/video-rating.entity'
import { VideoRenderEntity } from './entities/video-render.entity'
import { VideoReviewLessonRunEntity } from './entities/video-review-lesson-run.entity'
import { VideoReviewLessonService } from './review-lessons/video-review-lesson.service'
import { VideoReviewLessonsController } from './review-lessons/video-review-lessons.controller'
import { ClipComposeModule } from './compose/clip-compose.module'
import { VideoOverviewService } from './overview/video-overview.service'
import { VideoPublicationMetricsService } from './publish/video-publication-metrics.service'
import { VideoPublicationService } from './publish/video-publication.service'
import { VideoPublicationsController } from './publish/video-publications.controller'
import { MediaDeliveryService } from './studio/media-delivery.service'
import { VideoStudioActivityService } from './studio/video-studio-activity.service'
import { VideoDraftAssistantService } from './studio/video-draft-assistant.service'
import { VideoDraftHistoryService } from './studio/video-draft-history.service'
import { VideoDraftService } from './studio/video-draft.service'
import { VideoDraftsController } from './studio/video-drafts.controller'
import { VideoGenerationCreateService } from './studio/video-generation-create.service'
import { VideoGenerationQueryService } from './studio/video-generation-query.service'
import { VideoGenerationService } from './studio/video-generation.service'
import { VideoProductionService } from './studio/video-production.service'
import { VideoStudioPipelineService } from './studio/video-studio-pipeline.service'
import { VideoGenerationsController } from './studio/video-generations.controller'
import { VideoRatingService } from './studio/video-rating.service'
import { VideoRatingsController } from './studio/video-ratings.controller'
import { VideoRendersController } from './studio/video-renders.controller'
import { VideoScriptReviewService } from './studio/video-script-review.service'
import { VideoReviewAssetsService } from './studio/video-review-assets.service'
import { VideoReviewSuggestionService } from './studio/video-review-suggestion.service'
import { VideoReviewSuggestionsController } from './studio/video-review-suggestions.controller'
import { VideoStudioController } from './studio/video-studio.controller'
import { VideoClipService } from './clips/video-clip.service'
import { VideoClipsController } from './clips/video-clips.controller'
import { VideoMaterialNeedEntity } from './entities/video-material-need.entity'
import { VideoImageObservationEntity } from './entities/video-image-observation.entity'
import { VideoMaterialVersionEntity } from './entities/video-material-version.entity'
import { VideoProductViewEntity } from './entities/video-product-view.entity'
import { VideoReferenceImageEntity } from './entities/video-reference-image.entity'
import { MaterialNeedService } from './materials/material-need.service'
import { MaterialNeedsController } from './materials/material-needs.controller'
import { MaterialVersionService } from './materials/material-version.service'
import { ProductViewService } from './views/product-view.service'
import { ProductViewsController } from './views/product-views.controller'
import { ReferenceImageService } from './references/reference-image.service'
import { VideoCharacterService } from './references/video-character.service'
import { ReferenceImagesController } from './references/reference-images.controller'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      VideoGenerationEntity,
      VideoDraftRevisionEntity,
      VideoClipEntity,
      VideoProductViewEntity,
      VideoReferenceImageEntity,
      VideoImageObservationEntity,
      VideoMaterialNeedEntity,
      VideoMaterialVersionEntity,
      VideoRenderEntity,
      VideoRatingEntity,
      VideoAnalysisEntity,
      VideoPublicationEntity,
      VideoPublicationSnapshotEntity,
      VideoReviewLessonRunEntity,
    ]),
    BullModule.registerQueue(
      { name: QueueName.VIDEO_STUDIO },
      { name: QueueName.VIDEO_CLIPS },
      { name: QueueName.VIDEO_COMPOSE },
      { name: QueueName.VIDEO_PRODUCT_VIEWS },
      { name: QueueName.VIDEO_MATERIAL_PROPOSALS },
      { name: QueueName.VIDEO_MATERIAL_IMAGES },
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
    AssetModule,
    ClipComposeModule,
    PublisherModule,
  ],
  controllers: [
    VideoStudioController,
    VideoClipsController,
    VideoGenerationsController,
    VideoDraftsController,
    ProductViewsController,
    ReferenceImagesController,
    MaterialNeedsController,
    VideoRendersController,
    VideoRatingsController,
    VideoAnalysesController,
    VideoPublicationsController,
    VideoReviewSuggestionsController,
    VideoReviewLessonsController,
  ],
  providers: [
    VideoStudioActivityService,
    VideoDraftHistoryService,
    VideoDraftService,
    VideoDraftAssistantService,
    MediaDeliveryService,
    VideoClipService,
    ProductViewService,
    ReferenceImageService,
    VideoCharacterService,
    MaterialNeedService,
    MaterialVersionService,
    VideoStudioPipelineService,
    VideoGenerationQueryService,
    VideoGenerationCreateService,
    VideoProductionService,
    VideoGenerationService,
    VideoRatingService,
    VideoScriptReviewService,
    VideoReviewAssetsService,
    VideoReviewSuggestionService,
    VideoReviewLessonService,
    VideoAnalysisService,
    VideoAnalysisReviewService,
    VideoPublicationService,
    VideoPublicationMetricsService,
    VideoOverviewService,
  ],
  exports: [
    VideoDraftHistoryService,
    VideoDraftAssistantService,
    VideoClipService,
    ProductViewService,
    ReferenceImageService,
    VideoCharacterService,
    VideoOverviewService,
    VideoGenerationService,
    VideoPublicationService,
    VideoAnalysisService,
  ],
})
export class VideoModule {}
