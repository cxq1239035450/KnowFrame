/**
 * @file 素材库模块
 * @description 工作空间素材库：上传、筛选、修改与归档图片素材。对外只导出 AssetLibraryService，供视频模块把参考图、三视图手动存入素材库，或把素材添加为参考图；不依赖其他业务模块。
 */
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { StorageModule } from '@integrations/storage/storage.module'
import { AssetLibraryService } from './asset-library.service'
import { AssetsController } from './assets.controller'
import { AssetEntity } from './entities/asset.entity'

@Module({
  imports: [TypeOrmModule.forFeature([AssetEntity]), StorageModule],
  controllers: [AssetsController],
  providers: [AssetLibraryService],
  exports: [AssetLibraryService],
})
export class AssetModule {}
