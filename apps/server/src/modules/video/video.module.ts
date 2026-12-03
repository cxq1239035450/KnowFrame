/**
 * @file 视频模块
 * @description ③ 生成视频：脚本与分镜、镜头生成、配音、字幕、合成与质检。对外导出视频服务与制作服务，不依赖其他业务模块。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { QueueName } from '@enums/queue.enum'
import { LlmModule } from '@integrations/llm/llm.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { TtsModule } from '@integrations/tts/tts.module'
import { VideoGenModule } from '@integrations/video-gen/video-gen.module'
import { VideoProductionService } from './production/video-production.service'
import { VideoService } from './video.service'

@Module({
  imports: [BullModule.registerQueue({ name: QueueName.VIDEO }), LlmModule, VideoGenModule, TtsModule, StorageModule],
  providers: [VideoService, VideoProductionService],
  exports: [VideoService, VideoProductionService],
})
export class VideoModule {}
