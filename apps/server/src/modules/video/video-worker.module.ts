/**
 * @file 视频 worker 模块
 * @description 注册视频工作室、视频分析、bot 校验与成片发布四个队列的处理器；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。工作室、视频分析与成片发布的执行服务、关键帧抽取器只在这里提供，不从 VideoModule 导出；校验提交服务与发布数据同步服务在 API 与 worker 中各自提供实例。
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
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysisJobService } from './analysis/video-analysis-job.service'
import { VideoAnalysisReviewService } from './analysis/video-analysis-review.service'
import { VideoAnalysisProcessor } from './analysis/video-analysis.processor'
import { VideoFrameExtractor } from './analysis/video-frame-extractor'
import { VideoAnalysisEntity } from './entities/video-analysis.entity'
import { VideoGenerationEntity } from './entities/video-generation.entity'
import { VideoPublicationSnapshotEntity } from './entities/video-publication-snapshot.entity'
import { VideoPublicationEntity } from './entities/video-publication.entity'
import { VideoRenderEntity } from './entities/video-render.entity'
import { VideoMediaModule } from './media/video-media.module'
import { VideoPublicationJobService } from './publish/video-publication-job.service'
import { VideoPublicationMetricsService } from './publish/video-publication-metrics.service'
import { VideoPublicationProcessor } from './publish/video-publication.processor'
import { VideoReviewProcessor } from './review/video-review.processor'
import { VideoScriptReviewService } from './studio/video-script-review.service'
import { VideoStudioJobService } from './studio/video-studio-job.service'
import { VideoStudioProcessor } from './studio/video-studio.processor'
import { VideoModule } from './video.module'

@Module({
  imports: [
    VideoModule,
    TypeOrmModule.forFeature([
      VideoGenerationEntity,
      VideoRenderEntity,
      VideoAnalysisEntity,
      VideoPublicationEntity,
      VideoPublicationSnapshotEntity,
    ]),
    BullModule.registerQueue(
      { name: QueueName.VIDEO_REVIEW },
      { name: QueueName.VIDEO_STUDIO },
    ),
    AgentModule,
    StorageModule,
    ReviewerModule,
    KnowledgeModule,
    VideoMediaModule,
    PublisherModule,
  ],
  providers: [
    VideoStudioJobService,
    VideoStudioProcessor,
    VideoScriptReviewService,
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
  ],
})
export class VideoWorkerModule {}
