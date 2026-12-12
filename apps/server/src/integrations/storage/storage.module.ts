/**
 * @file 存储能力模块
 * @description 根据 STORAGE_PROVIDER 选择 mock、local 或私有 OSS；可显式开启旧本地对象读取兼容，所有新写入始终由选定存储负责。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { STORAGE_PORT, type StoragePort } from './storage.port'
import { LocalStorageAdapter } from './adapters/local.adapter'
import { MockStorageAdapter } from './adapters/mock.adapter'
import { OssStorageAdapter } from './adapters/oss.adapter'
import { FallbackStorageAdapter } from './adapters/fallback.adapter'
import { ossOptions } from './oss-options'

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
          case 'oss': {
            const primary = new OssStorageAdapter(
              ossOptions({
                OSS_REGION: config.get('OSS_REGION', { infer: true }),
                OSS_BUCKET: config.get('OSS_BUCKET', { infer: true }),
                OSS_ENDPOINT: config.get('OSS_ENDPOINT', { infer: true }),
                OSS_ACCESS_KEY_ID: config.get('OSS_ACCESS_KEY_ID', { infer: true }),
                OSS_ACCESS_KEY_SECRET: config.get('OSS_ACCESS_KEY_SECRET', { infer: true }),
                OSS_STS_TOKEN: config.get('OSS_STS_TOKEN', { infer: true }),
                OSS_PREFIX: config.get('OSS_PREFIX', { infer: true }),
                OSS_REQUEST_TIMEOUT_MS: config.get('OSS_REQUEST_TIMEOUT_MS', { infer: true }),
                OSS_SIGNED_URL_TTL_SEC: config.get('OSS_SIGNED_URL_TTL_SEC', { infer: true }),
              }),
            )
            return config.get('OSS_LOCAL_FALLBACK_ENABLED', { infer: true })
              ? new FallbackStorageAdapter(
                  primary,
                  new LocalStorageAdapter(config.get('STORAGE_LOCAL_DIR', { infer: true })),
                )
              : primary
          }
        }
      },
    },
  ],
  exports: [STORAGE_PORT],
})
export class StorageModule {}
