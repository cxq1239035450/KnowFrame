/**
 * @file OSS 适配器配置映射
 * @description 从已校验的后端配置构造 OSS 参数，供 Nest 工厂及存储迁移命令复用，不读取或打印环境密钥。
 */
import type { Env } from '@configs/env.config'
import type { OssStorageOptions } from './adapters/oss.adapter'

export function ossOptions(
  env: Pick<
    Env,
    | 'OSS_REGION'
    | 'OSS_BUCKET'
    | 'OSS_ENDPOINT'
    | 'OSS_ACCESS_KEY_ID'
    | 'OSS_ACCESS_KEY_SECRET'
    | 'OSS_STS_TOKEN'
    | 'OSS_PREFIX'
    | 'OSS_REQUEST_TIMEOUT_MS'
    | 'OSS_SIGNED_URL_TTL_SEC'
  >,
): OssStorageOptions {
  if (!env.OSS_REGION || !env.OSS_BUCKET || !env.OSS_ACCESS_KEY_ID || !env.OSS_ACCESS_KEY_SECRET)
    throw new Error('OSS 配置不完整，请配置 Bucket、区域及访问凭据')
  return {
    region: env.OSS_REGION,
    bucket: env.OSS_BUCKET,
    endpoint: env.OSS_ENDPOINT,
    accessKeyId: env.OSS_ACCESS_KEY_ID,
    accessKeySecret: env.OSS_ACCESS_KEY_SECRET,
    stsToken: env.OSS_STS_TOKEN,
    prefix: env.OSS_PREFIX,
    timeoutMs: env.OSS_REQUEST_TIMEOUT_MS,
    signedUrlTtlSec: env.OSS_SIGNED_URL_TTL_SEC,
  }
}
