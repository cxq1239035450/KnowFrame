/**
 * @file 视频发布能力接口
 * @description 定义把成片发布到社媒平台投放位置、读取已发布视频数据的接口及注入 token；入参出参只用项目自己的类型，不暴露平台 SDK 类型。幂等键由调用方按发布记录与提交次数生成，同一键重复调用不得重复发布。
 */
import type { PublishMarket, PublishPlacement, PublishPlatform } from '@knowframe/shared'
import type { EngineInfo } from '../integration.types'

export const PUBLISHER_PORT = Symbol('PUBLISHER_PORT')

export interface PublishVideoInput {
  idempotencyKey: string
  platform: PublishPlatform
  placement: PublishPlacement
  market: PublishMarket
  title: string | null
  caption: string
  hashtags: string[]
  video: { bytes: Buffer; contentType: string }
  /** 视频时长（秒），未知为 null */
  durationSec: number | null
}

export interface PublishVideoResult {
  externalId: string
  externalUrl: string
  publishedAt: Date
}

export interface FetchVideoMetricsInput {
  platform: PublishPlatform
  placement: PublishPlacement
  externalId: string
  publishedAt: Date
  durationSec: number | null
}

/** 平台返回的累计数据；互动率由业务模块计算 */
export interface PublishedVideoMetrics {
  views: number
  likes: number
  comments: number
  shares: number
  saves: number
  followersGained: number
  avgWatchSec: number
  /** 完播率，0–1 */
  completionRate: number
}

export interface PublisherPort {
  readonly engine: EngineInfo
  publish(input: PublishVideoInput): Promise<PublishVideoResult>
  fetchMetrics(input: FetchVideoMetricsInput): Promise<PublishedVideoMetrics>
}
