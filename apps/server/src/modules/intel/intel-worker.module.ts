/**
 * @file 情报 worker 模块
 * @description 注册 intel 队列处理器（采集、bot 校验、用户画像推断、爆款规律总结与每日定时采集）；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。
 */
import { Module } from '@nestjs/common'
import { IntelModule } from './intel.module'
import { IntelProcessor } from './intel.processor'

@Module({
  imports: [IntelModule],
  providers: [IntelProcessor],
})
export class IntelWorkerModule {}
