/**
 * @file 视频 worker 模块
 * @description 注册制作队列处理器；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。
 */
import { Module } from '@nestjs/common'
import { VideoModule } from './video.module'
import { VideoProduceProcessor } from './video.processor'

@Module({
  imports: [VideoModule],
  providers: [VideoProduceProcessor],
})
export class VideoWorkerModule {}
