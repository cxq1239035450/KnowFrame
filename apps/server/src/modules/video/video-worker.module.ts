/**
 * @file 视频 worker 模块
 * @description 注册视频工作室、产品三视图、素材拓展（需求分析与素材图生成）、视频分析、bot 校验、审核经验整理与成片发布及 ComfyUI 镜头生成队列的处理器；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。工作室、视频分析与成片发布的执行服务、关键帧抽取器与镜头配图补边器只在这里提供（镜头合成器来自 ClipComposeModule），不从 VideoModule 导出；校验提交服务与发布数据同步服务在 API 与 worker 中各自提供实例。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import type { Env } from '@configs/env.config'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { PublisherModule } from '@integrations/publisher/publisher.module'
import { ReviewerModule } from '@integrations/reviewer/reviewer.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { VideoDownloadModule } from '@integrations/video-download/video-download.module'
import { AssetModule } from '@modules/asset/asset.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysisJobService } from './analysis/video-analysis-job.service'
import { VideoAnalysisReviewService } from './analysis/video-analysis-review.service'
import { VideoAnalysisProcessor } from './analysis/video-analysis.processor'
import { VideoFrameExtractor } from './analysis/video-frame-extractor'
import { VideoAnalysisEntity } from './entities/video-analysis.entity'
import { VideoGenerationEntity } from './entities/video-generation.entity'
import { VideoClipEntity } from './entities/video-clip.entity'
import { VideoGenModule } from '@integrations/video-gen/video-gen.module'
import { VideoPublicationSnapshotEntity } from './entities/video-publication-snapshot.entity'
import { VideoPublicationEntity } from './entities/video-publication.entity'
import { VideoRenderEntity } from './entities/video-render.entity'
import { VideoReviewLessonRunEntity } from './entities/video-review-lesson-run.entity'
import { VideoReviewLessonService } from './review-lessons/video-review-lesson.service'
import { ClipComposeModule } from './compose/clip-compose.module'
import { VideoPublicationJobService } from './publish/video-publication-job.service'
import { VideoPublicationMetricsService } from './publish/video-publication-metrics.service'
import { VideoPublicationProcessor } from './publish/video-publication.processor'
import { VideoReviewProcessor } from './review/video-review.processor'
import { VideoScriptReviewService } from './studio/video-script-review.service'
import { VideoReviewAssetsService } from './studio/video-review-assets.service'
import { VideoRenderJobService } from './studio/video-render-job.service'
import { VideoScriptJobService } from './studio/video-script-job.service'
import { VideoScriptReferencesService } from './studio/video-script-references.service'
import { VideoStudioJobStateService } from './studio/video-studio-job-state.service'
import { VideoStudioJobService } from './studio/video-studio-job.service'
import { VideoStudioProcessor } from './studio/video-studio.processor'
import { VideoComposeProcessor } from './studio/video-compose.processor'
import { VideoModule } from './video.module'
import { ClipImageFitter } from './clips/clip-image-fitter'
import { VideoClipJobService } from './clips/video-clip-job.service'
import { ImagePadder } from './media/image-padder'
import { ClipRecoveryService } from './clips/clip-recovery.service'
import { VideoClipProcessor } from './clips/video-clip.processor'
import { VideoMaterialNeedEntity } from './entities/video-material-need.entity'
import { VideoImageObservationEntity } from './entities/video-image-observation.entity'
import { VideoMaterialVersionEntity } from './entities/video-material-version.entity'
import { VideoProductViewEntity } from './entities/video-product-view.entity'
import { VideoReferenceImageEntity } from './entities/video-reference-image.entity'
import { MaterialImageJobService } from './materials/material-image-job.service'
import { MaterialImageProcessor } from './materials/material-image.processor'
import { MaterialProposalJobService } from './materials/material-proposal-job.service'
import { MaterialProposalProcessor } from './materials/material-proposal.processor'
import { MaterialRefineJobService } from './materials/material-refine-job.service'
import { ProductViewJobService } from './views/product-view-job.service'
import { ProductViewProcessor } from './views/product-view.processor'

@Module({
  imports: [
    VideoModule,
    TypeOrmModule.forFeature([
      VideoGenerationEntity,
      VideoClipEntity,
      VideoProductViewEntity,
      VideoReferenceImageEntity,
      VideoImageObservationEntity,
      VideoMaterialNeedEntity,
      VideoMaterialVersionEntity,
      VideoRenderEntity,
      VideoAnalysisEntity,
      VideoPublicationEntity,
      VideoPublicationSnapshotEntity,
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
    PublisherModule,
    VideoDownloadModule,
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
    VideoAnalysisReviewService,
    VideoAnalysisJobService,
    VideoAnalysisProcessor,
    VideoReviewProcessor,
    VideoPublicationMetricsService,
    VideoPublicationJobService,
    VideoPublicationProcessor,
    {
      provide: VideoFrameExtractor,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): VideoFrameExtractor =>
        new VideoFrameExtractor({
          ffmpegPath: config.get('FFMPEG_PATH', { infer: true }),
          ffprobePath: config.get('FFPROBE_PATH', { infer: true }),
        }),
    },
    {
      provide: ImagePadder,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ImagePadder =>
        new ImagePadder({ ffmpegPath: config.get('FFMPEG_PATH', { infer: true }) }),
    },
  ],
})
export class VideoWorkerModule {}
