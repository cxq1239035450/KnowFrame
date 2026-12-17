/**
 * @file 视频模块
 * @description 视频业务聚合模块：组合独立限界上下文子模块 VideoAnalysisModule（视频分析）与 VideoPublishModule（成片发布），并在本模块内承载视频创作工作台（脚本、草稿与历史版本、产品三视图、参考图与角色卡绑定、素材拓展、生成前审核与经验整理、镜头生成、剪辑合成与评分）及首页概览服务。对外重导出子模块与工作室公开服务，保持外部模块依赖契约稳定。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { PublisherModule } from '@integrations/publisher/publisher.module'
import { ReviewerModule } from '@integrations/reviewer/reviewer.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { VideoGenModule } from '@integrations/video-gen/video-gen.module'
import { AssetModule } from '@modules/asset/asset.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysisModule } from './analysis/video-analysis.module'
import { VideoClipService } from './clips/video-clip.service'
import { VideoClipsController } from './clips/video-clips.controller'
import { ClipComposeModule } from './compose/clip-compose.module'
import { VideoAnalysisEntity } from './entities/video-analysis.entity'
import { VideoClipEntity } from './entities/video-clip.entity'
import { VideoDraftRevisionEntity } from './entities/video-draft-revision.entity'
import { VideoGenerationEntity } from './entities/video-generation.entity'
import { VideoImageObservationEntity } from './entities/video-image-observation.entity'
import { VideoMaterialNeedEntity } from './entities/video-material-need.entity'
import { VideoMaterialVersionEntity } from './entities/video-material-version.entity'
import { VideoProductViewEntity } from './entities/video-product-view.entity'
import { VideoPublicationEntity } from './entities/video-publication.entity'
import { VideoRatingEntity } from './entities/video-rating.entity'
import { VideoReferenceImageEntity } from './entities/video-reference-image.entity'
import { VideoRenderEntity } from './entities/video-render.entity'
import { VideoReviewLessonRunEntity } from './entities/video-review-lesson-run.entity'
import { MaterialNeedService } from './materials/material-need.service'
import { MaterialNeedsController } from './materials/material-needs.controller'
import { MaterialVersionService } from './materials/material-version.service'
import { VideoOverviewService } from './overview/video-overview.service'
import { VideoPublishModule } from './publish/video-publish.module'
import { ReferenceImageService } from './references/reference-image.service'
import { ReferenceImagesController } from './references/reference-images.controller'
import { VideoCharacterService } from './references/video-character.service'
import { VideoReviewLessonService } from './review-lessons/video-review-lesson.service'
import { VideoReviewLessonsController } from './review-lessons/video-review-lessons.controller'
import { MediaDeliveryService } from './studio/media-delivery.service'
import { VideoBriefOptionsService } from './studio/video-brief-options.service'
import { VideoDraftAssistantService } from './studio/video-draft-assistant.service'
import { VideoDraftHistoryService } from './studio/video-draft-history.service'
import { VideoDraftService } from './studio/video-draft.service'
import { VideoDraftsController } from './studio/video-drafts.controller'
import { VideoGenerationCreateService } from './studio/video-generation-create.service'
import { VideoGenerationQueryService } from './studio/video-generation-query.service'
import { VideoGenerationService } from './studio/video-generation.service'
import { VideoGenerationsController } from './studio/video-generations.controller'
import { VideoProductionService } from './studio/video-production.service'
import { VideoRatingService } from './studio/video-rating.service'
import { VideoRatingsController } from './studio/video-ratings.controller'
import { VideoRendersController } from './studio/video-renders.controller'
import { VideoReviewAssetsService } from './studio/video-review-assets.service'
import { VideoReviewSuggestionService } from './studio/video-review-suggestion.service'
import { VideoReviewSuggestionsController } from './studio/video-review-suggestions.controller'
import { VideoScriptReviewService } from './studio/video-script-review.service'
import { VideoStudioActivityService } from './studio/video-studio-activity.service'
import { VideoStudioPipelineService } from './studio/video-studio-pipeline.service'
import { VideoStudioController } from './studio/video-studio.controller'
import { ProductViewService } from './views/product-view.service'
import { ProductViewsController } from './views/product-views.controller'

@Module({
  imports: [
    VideoAnalysisModule,
    VideoPublishModule,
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
      VideoReviewLessonRunEntity,
      VideoAnalysisEntity,
      VideoPublicationEntity,
    ]),
    BullModule.registerQueue(
      { name: QueueName.VIDEO_STUDIO },
      { name: QueueName.VIDEO_CLIPS },
      { name: QueueName.VIDEO_COMPOSE },
      { name: QueueName.VIDEO_PRODUCT_VIEWS },
      { name: QueueName.VIDEO_MATERIAL_PROPOSALS },
      { name: QueueName.VIDEO_MATERIAL_IMAGES },
      { name: QueueName.VIDEO_REVIEW },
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
    VideoReviewSuggestionsController,
    VideoReviewLessonsController,
    VideoDraftsController,
    ProductViewsController,
    ReferenceImagesController,
    MaterialNeedsController,
    VideoRendersController,
    VideoRatingsController,
  ],
  providers: [
    VideoStudioActivityService,
    VideoDraftHistoryService,
    VideoDraftService,
    VideoDraftAssistantService,
    VideoBriefOptionsService,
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
    VideoOverviewService,
  ],
  exports: [
    VideoAnalysisModule,
    VideoPublishModule,
    VideoDraftHistoryService,
    VideoDraftAssistantService,
    VideoBriefOptionsService,
    VideoClipService,
    ProductViewService,
    ReferenceImageService,
    VideoCharacterService,
    VideoOverviewService,
    VideoGenerationService,
  ],
})
export class VideoModule {}
