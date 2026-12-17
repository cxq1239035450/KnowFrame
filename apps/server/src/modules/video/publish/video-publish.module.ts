/**
 * @file 视频发布子模块
 * @description 封装成片多平台投放提交、发布记录查询、数据汇总趋势与指标同步服务，与视频分析及创作生产链路解耦；对外导出 VideoPublicationService 与 VideoPublicationMetricsService。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { PublisherModule } from '@integrations/publisher/publisher.module'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoPublicationSnapshotEntity } from '../entities/video-publication-snapshot.entity'
import { VideoPublicationEntity } from '../entities/video-publication.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import { VideoPublicationMetricsService } from './video-publication-metrics.service'
import { VideoPublicationService } from './video-publication.service'
import { VideoPublicationsController } from './video-publications.controller'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      VideoPublicationEntity,
      VideoPublicationSnapshotEntity,
      VideoRenderEntity,
      VideoGenerationEntity,
    ]),
    BullModule.registerQueue({ name: QueueName.VIDEO_PUBLISH }),
    PublisherModule,
  ],
  controllers: [VideoPublicationsController],
  providers: [VideoPublicationMetricsService, VideoPublicationService],
  exports: [VideoPublicationService, VideoPublicationMetricsService],
})
export class VideoPublishModule {}
