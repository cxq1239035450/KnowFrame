/**
 * @file 本地媒体迁移到 OSS 命令
 * @description 默认仅统计文件；--apply 时校验 OSS 配置并上传核对，不改环境配置、不删除本地媒体，不输出密钥。
 */
import { loadEnv, validateEnv } from '@configs/env.config'
import { OssStorageAdapter } from './adapters/oss.adapter'
import { ossOptions } from './oss-options'
import { migrateLocalStorage } from './migrate-local'

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter(arg => arg !== '--')
  if (args.some(arg => arg !== '--apply')) throw new Error('仅支持 --apply；不传参数时为预览')
  const env = loadEnv()
  const apply = args.includes('--apply')
  // loadEnv 已转换 bool 等字段，只将 OSS 相关原始配置再次校验。
  if (apply)
    validateEnv({
      DB_USERNAME: 'migration',
      DB_PASSWORD: 'unused',
      DB_DATABASE: 'unused',
      STORAGE_PROVIDER: 'oss',
      OSS_REGION: env.OSS_REGION,
      OSS_BUCKET: env.OSS_BUCKET,
      OSS_ENDPOINT: env.OSS_ENDPOINT,
      OSS_ACCESS_KEY_ID: env.OSS_ACCESS_KEY_ID,
      OSS_ACCESS_KEY_SECRET: env.OSS_ACCESS_KEY_SECRET,
      OSS_PREFIX: env.OSS_PREFIX,
    })
  const target = apply ? new OssStorageAdapter(ossOptions(env)) : undefined
  const result = await migrateLocalStorage(env.STORAGE_LOCAL_DIR, target)
  process.stdout.write(`${JSON.stringify(result)}\n`)
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : '存储迁移失败'}\n`)
  process.exitCode = 1
})
