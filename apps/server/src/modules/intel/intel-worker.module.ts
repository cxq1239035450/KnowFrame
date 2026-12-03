/**
 * @file 情报 worker 模块
 * @description 注册采集队列处理器；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。
 */
import { Module } from '@nestjs/common'
import { IntelModule } from './intel.module'
import { IntelCollectProcessor } from './intel.processor'

@Module({
  imports: [IntelModule],
  providers: [IntelCollectProcessor],
})
export class IntelWorkerModule {}
