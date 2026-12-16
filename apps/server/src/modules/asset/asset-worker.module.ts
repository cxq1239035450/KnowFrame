/**
 * @file 素材库 worker 模块
 * @description 注册角色设定图生成队列的处理器与执行服务；只被 worker 进程（或开启 API_RUN_WORKERS 的 API 进程）引入。设定图经 AssetModule 导出的素材库服务存入素材库。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { AssetModule } from './asset.module'
import { CharacterSheetJobService } from './characters/character-sheet-job.service'
import { CharacterSheetProcessor } from './characters/character-sheet.processor'
import { CharacterImageEntity } from './entities/character-image.entity'
import { CharacterEntity } from './entities/character.entity'

@Module({
  imports: [
    AssetModule,
    TypeOrmModule.forFeature([CharacterEntity, CharacterImageEntity]),
    BullModule.registerQueue({ name: QueueName.CHARACTER_SHEETS }),
    AgentModule,
    StorageModule,
  ],
  providers: [CharacterSheetJobService, CharacterSheetProcessor],
})
export class AssetWorkerModule {}
