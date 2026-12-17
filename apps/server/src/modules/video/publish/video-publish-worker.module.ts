/**
 * @file 视频发布 worker 子模块
 * @description 注册 video-publish 队列处理器与成片发布执行服务；只由 VideoWorkerModule 在队列消费进程中引入。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { PublisherModule } from '@integrations/publisher/publisher.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { VideoPublicationEntity } from '../entities/video-publication.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import { VideoPublishModule } from './video-publish.module'
import { VideoPublicationJobService } from './video-publication-job.service'
import { VideoPublicationProcessor } from './video-publication.processor'

@Module({
  imports: [
    VideoPublishModule,
    TypeOrmModule.forFeature([VideoPublicationEntity, VideoRenderEntity]),
    BullModule.registerQueue({ name: QueueName.VIDEO_PUBLISH }),
    PublisherModule,
    StorageModule,
  ],
  providers: [VideoPublicationJobService, VideoPublicationProcessor],
})
export class VideoPublishWorkerModule {}
