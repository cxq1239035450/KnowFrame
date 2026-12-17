/**
 * @file 视频 worker 模块
 * @description 汇总视频领域的队列消费子模块（VideoAnalysisWorkerModule 与 VideoPublishWorkerModule）及视频创作工作台处理器（脚本、产品三视图、素材拓展、镜头生成、手工合成与 bot 校验/经验整理）；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import type { Env } from '@configs/env.config'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { ReviewerModule } from '@integrations/reviewer/reviewer.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { VideoGenModule } from '@integrations/video-gen/video-gen.module'
import { AssetModule } from '@modules/asset/asset.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysisWorkerModule } from './analysis/video-analysis-worker.module'
import { ClipImageFitter } from './clips/clip-image-fitter'
import { ClipRecoveryService } from './clips/clip-recovery.service'
import { VideoClipJobService } from './clips/video-clip-job.service'
import { VideoClipProcessor } from './clips/video-clip.processor'
import { ClipComposeModule } from './compose/clip-compose.module'
import { VideoClipEntity } from './entities/video-clip.entity'
import { VideoGenerationEntity } from './entities/video-generation.entity'
import { VideoImageObservationEntity } from './entities/video-image-observation.entity'
import { VideoMaterialNeedEntity } from './entities/video-material-need.entity'
import { VideoMaterialVersionEntity } from './entities/video-material-version.entity'
import { VideoProductViewEntity } from './entities/video-product-view.entity'
import { VideoReferenceImageEntity } from './entities/video-reference-image.entity'
import { VideoRenderEntity } from './entities/video-render.entity'
import { VideoReviewLessonRunEntity } from './entities/video-review-lesson-run.entity'
import { MaterialImageJobService } from './materials/material-image-job.service'
import { MaterialImageProcessor } from './materials/material-image.processor'
import { MaterialProposalJobService } from './materials/material-proposal-job.service'
import { MaterialProposalProcessor } from './materials/material-proposal.processor'
import { MaterialRefineJobService } from './materials/material-refine-job.service'
import { ImagePadder } from './media/image-padder'
import { VideoPublishWorkerModule } from './publish/video-publish-worker.module'
import { VideoReviewLessonService } from './review-lessons/video-review-lesson.service'
import { VideoReviewProcessor } from './review/video-review.processor'
import { VideoComposeProcessor } from './studio/video-compose.processor'
import { VideoRenderJobService } from './studio/video-render-job.service'
import { VideoReviewAssetsService } from './studio/video-review-assets.service'
import { VideoScriptJobService } from './studio/video-script-job.service'
import { VideoScriptReferencesService } from './studio/video-script-references.service'
import { VideoScriptReviewService } from './studio/video-script-review.service'
import { VideoStudioJobStateService } from './studio/video-studio-job-state.service'
import { VideoStudioJobService } from './studio/video-studio-job.service'
import { VideoStudioProcessor } from './studio/video-studio.processor'
import { VideoModule } from './video.module'
import { ProductViewJobService } from './views/product-view-job.service'
import { ProductViewProcessor } from './views/product-view.processor'

@Module({
  imports: [
    VideoModule,
    VideoAnalysisWorkerModule,
    VideoPublishWorkerModule,
    TypeOrmModule.forFeature([
      VideoGenerationEntity,
      VideoClipEntity,
      VideoProductViewEntity,
      VideoReferenceImageEntity,
      VideoImageObservationEntity,
      VideoMaterialNeedEntity,
      VideoMaterialVersionEntity,
      VideoRenderEntity,
      VideoReviewLessonRunEntity,
    ]),
    BullModule.registerQueue(
      { name: QueueName.VIDEO_REVIEW },
      { name: QueueName.VIDEO_STUDIO },
      { name: QueueName.VIDEO_CLIPS },
      { name: QueueName.VIDEO_COMPOSE },
      { name: QueueName.VIDEO_PRODUCT_VIEWS },
      { name: QueueName.VIDEO_MATERIAL_PROPOSALS },
      { name: QueueName.VIDEO_MATERIAL_IMAGES },
    ),
    AgentModule,
    StorageModule,
    VideoGenModule,
    ReviewerModule,
    KnowledgeModule,
    EnterpriseModule,
    AssetModule,
    ClipComposeModule,
  ],
  providers: [
    ProductViewJobService,
    ProductViewProcessor,
    MaterialProposalJobService,
    MaterialProposalProcessor,
    MaterialImageJobService,
    MaterialRefineJobService,
    MaterialImageProcessor,
    ClipImageFitter,
    VideoClipJobService,
    VideoClipProcessor,
    ClipRecoveryService,
    VideoStudioJobStateService,
    VideoScriptReferencesService,
    VideoScriptJobService,
    VideoRenderJobService,
    VideoStudioJobService,
    VideoStudioProcessor,
    VideoComposeProcessor,
    VideoScriptReviewService,
    VideoReviewAssetsService,
    VideoReviewLessonService,
    VideoReviewProcessor,
    {
      provide: ImagePadder,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ImagePadder =>
        new ImagePadder({ ffmpegPath: config.get('FFMPEG_PATH', { infer: true }) }),
    },
  ],
})
export class VideoWorkerModule {}
