/**
 * @file 素材库模块
 * @description 工作空间素材库：上传、筛选、修改与归档图片素材与背景音乐；角色卡（角色设定、图片与 Agent 生成的设定图，图片文件存放在素材库）。对外只导出 AssetLibraryService，供视频模块把参考图、三视图手动存入素材库，把素材添加为参考图、取用背景音乐作为成片配乐，以及选用角色、读取角色设定与主图；不依赖其他业务模块，音频时长经媒体探测接入层读取。角色设定图的生成任务在这里投递，处理器只注册在 AssetWorkerModule。
 */
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { QueueName } from '@enums/queue.enum'
import { AgentModule } from '@integrations/agent/agent.module'
import { MediaProbeModule } from '@integrations/media-probe/media-probe.module'
import { StorageModule } from '@integrations/storage/storage.module'
import { AssetLibraryService } from './asset-library.service'
import { AssetsController } from './assets.controller'
import { CharacterLibraryService } from './characters/character-library.service'
import { CharacterTraitExtractService } from './characters/character-trait-extract.service'
import { CharactersController } from './characters.controller'
import { AssetEntity } from './entities/asset.entity'
import { CharacterImageEntity } from './entities/character-image.entity'
import { CharacterEntity } from './entities/character.entity'

@Module({
  imports: [
    TypeOrmModule.forFeature([AssetEntity, CharacterEntity, CharacterImageEntity]),
    BullModule.registerQueue({ name: QueueName.CHARACTER_SHEETS }),
    AgentModule,
    StorageModule,
    MediaProbeModule,
  ],
  controllers: [AssetsController, CharactersController],
  providers: [AssetLibraryService, CharacterLibraryService, CharacterTraitExtractService],
  exports: [AssetLibraryService],
})
export class AssetModule {}
