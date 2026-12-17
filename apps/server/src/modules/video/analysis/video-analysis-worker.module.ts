/**
 * @file 视频分析 worker 子模块
 * @description 注册 video-analysis 队列处理器、视频下载与关键帧抽取执行服务；只由 VideoWorkerModule 在队列消费进程中引入。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import type { Env } from '@configs/env.config'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { VideoDownloadModule } from '@integrations/video-download/video-download.module'
import { EnterpriseModule } from '@modules/enterprise/enterprise.module'
import { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { VideoAnalysisJobService } from './video-analysis-job.service'
import { VideoAnalysisModule } from './video-analysis.module'
import { VideoAnalysisProcessor } from './video-analysis.processor'
import { VideoFrameExtractor } from './video-frame-extractor'

@Module({
  imports: [
    VideoAnalysisModule,
    TypeOrmModule.forFeature([VideoAnalysisEntity]),
    BullModule.registerQueue({ name: QueueName.VIDEO_ANALYSIS }),
    AgentModule,
    StorageModule,
    VideoDownloadModule,
    EnterpriseModule,
  ],
  providers: [
    VideoAnalysisJobService,
    VideoAnalysisProcessor,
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
export class VideoAnalysisWorkerModule {}
