/**
 * @file 队列消费模块
 * @description 汇总所有队列处理器；worker 进程必定引入，API 进程在 API_RUN_WORKERS 开启时引入。
 */
import { Module } from '@nestjs/common'
import { AssetWorkerModule } from '@modules/asset/asset-worker.module'
import { EnterpriseWorkerModule } from '@modules/enterprise/enterprise-worker.module'
import { HomeWorkerModule } from '@modules/home/home-worker.module'
import { IntelWorkerModule } from '@modules/intel/intel-worker.module'
import { KnowledgeWorkerModule } from '@modules/knowledge/knowledge-worker.module'
import { VideoWorkerModule } from '@modules/video/video-worker.module'

@Module({
  imports: [
    IntelWorkerModule,
    KnowledgeWorkerModule,
    VideoWorkerModule,
    HomeWorkerModule,
    EnterpriseWorkerModule,
    AssetWorkerModule,
  ],
})
export class WorkersModule {}
