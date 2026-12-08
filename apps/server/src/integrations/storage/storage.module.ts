/**
 * @file 存储能力模块
 * @description 根据 STORAGE_PROVIDER 选择适配器（mock 进程内存或 local 本地磁盘）并以 STORAGE_PORT 导出。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { STORAGE_PORT, type StoragePort } from './storage.port'
import { LocalStorageAdapter } from './adapters/local.adapter'
import { MockStorageAdapter } from './adapters/mock.adapter'

@Module({
  providers: [
    {
      provide: STORAGE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): StoragePort => {
        const provider = config.get('STORAGE_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            return new MockStorageAdapter()
          case 'local':
            return new LocalStorageAdapter(config.get('STORAGE_LOCAL_DIR', { infer: true }))
        }
      },
    },
  ],
  exports: [STORAGE_PORT],
})
export class StorageModule {}
