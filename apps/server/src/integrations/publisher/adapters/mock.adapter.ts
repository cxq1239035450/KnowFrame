/**
 * @file 视频发布 mock 适配器
 * @description 演示用的离线发布实现：发布按配置等待几秒后返回平台链接形态的模拟视频 id 与链接，并按幂等键的哈希以配置的比例模拟平台拒绝（不可重试）；视频数据按视频 id、投放位置与发布后经过的时间计算，同一时刻结果确定，随时间单调增长并逐渐饱和。
 */
import { createHash } from 'crypto'
import type { PublishPlacement, PublishPlatform } from '@knowframe/shared'
import { IntegrationError } from '../../integration.error'
import type { EngineInfo } from '../../integration.types'
import type {
  FetchVideoMetricsInput,
  PublishedVideoMetrics,
  PublisherPort,
  PublishVideoInput,
  PublishVideoResult,
} from '../publisher.port'

export interface MockPublisherOptions {
  /** 模拟发布耗时 */
  delayMs: number
  /** 按幂等键哈希模拟平台拒绝的比例，0–1 */
  failureRate: number
  /** 便于测试注入时间 */
  now?: () => Date
}

/** 各投放位置的基准播放量上限，用于让信息流类位置的数据明显高于快拍类 */
const BASE_VIEWS: Record<PublishPlacement, number> = {
  'tiktok-feed': 24_000,
  'tiktok-stories': 3_500,
  'youtube-shorts': 18_000,
  'youtube-video': 7_000,
  'facebook-reels': 12_000,
  'facebook-stories': 2_500,
  'instagram-reels': 15_000,
  'instagram-stories': 3_000,
}

const DEFAULT_DURATION_SEC = 15
const HOUR_MS = 3_600_000

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest()
}

/** 把哈希的第 index 个 32 位分段映射到 [min, max) */
function pick(hash: Buffer, index: number, min: number, max: number): number {
  const offset = (index * 4) % (hash.length - 3)
  return min + (hash.readUInt32BE(offset) / 0x1_0000_0000) * (max - min)
}

function numericId(hash: Buffer, digits: number): string {
  const value = hash.readBigUInt64BE(0) % 10n ** BigInt(digits)
  return value.toString().padStart(digits, '7')
}

function buildExternalUrl(platform: PublishPlatform, placement: PublishPlacement, hash: Buffer) {
  const slug = hash.toString('base64url').slice(0, 11)
  switch (platform) {
    case 'tiktok':
      return `https://www.tiktok.com/@knowframe.demo/video/${numericId(hash, 19)}`
    case 'youtube':
      return placement === 'youtube-shorts'
        ? `https://www.youtube.com/shorts/${slug}`
        : `https://www.youtube.com/watch?v=${slug}`
    case 'facebook':
      return placement === 'facebook-reels'
        ? `https://www.facebook.com/reel/${numericId(hash, 16)}`
        : `https://www.facebook.com/stories/${numericId(hash, 16)}`
    case 'instagram':
      return placement === 'instagram-reels'
        ? `https://www.instagram.com/reel/${slug}/`
        : `https://www.instagram.com/stories/knowframe.demo/${numericId(hash, 19)}/`
  }
}

export class MockPublisherAdapter implements PublisherPort {
  readonly engine: EngineInfo = { id: 'mock', label: '模拟发布（mock）' }

  constructor(private readonly options: MockPublisherOptions) {}

  async publish(input: PublishVideoInput): Promise<PublishVideoResult> {
    if (input.video.bytes.length === 0) {
      throw new IntegrationError('publisher', '视频文件为空，无法发布', false)
    }
    if (this.options.delayMs > 0) {
      await new Promise(resolve => setTimeout(resolve, this.options.delayMs))
    }
    const hash = digest(`${input.placement}:${input.idempotencyKey}`)
    if (pick(hash, 7, 0, 1) < this.options.failureRate) {
      throw new IntegrationError('publisher', '平台审核未通过（模拟失败，可重新发布）', false)
    }
    return {
      externalId: `mock-${hash.toString('hex').slice(0, 16)}`,
      externalUrl: buildExternalUrl(input.platform, input.placement, hash),
      publishedAt: (this.options.now ?? (() => new Date()))(),
    }
  }

  async fetchMetrics(input: FetchVideoMetricsInput): Promise<PublishedVideoMetrics> {
    const hash = digest(`${input.placement}:${input.externalId}`)
    const now = (this.options.now ?? (() => new Date()))()
    const hours = Math.max(0, (now.getTime() - input.publishedAt.getTime()) / HOUR_MS)
    const potential = BASE_VIEWS[input.placement] * pick(hash, 0, 0.3, 3)
    // 时间常数 1.5–6 小时：演示时几分钟内就能看到数据变化，一两天后趋于稳定
    const growth = 1 - Math.exp(-hours / pick(hash, 1, 1.5, 6))
    const views = Math.floor(potential * growth)
    const durationSec = input.durationSec ?? DEFAULT_DURATION_SEC
    return {
      views,
      likes: Math.floor(views * pick(hash, 2, 0.03, 0.09)),
      comments: Math.floor(views * pick(hash, 3, 0.002, 0.008)),
      shares: Math.floor(views * pick(hash, 4, 0.002, 0.01)),
      saves: Math.floor(views * pick(hash, 5, 0.003, 0.015)),
      followersGained: Math.floor(views * pick(hash, 6, 0.001, 0.004)),
      avgWatchSec: views === 0 ? 0 : Math.round(durationSec * pick(hash, 8, 0.35, 0.7) * 10) / 10,
      completionRate: views === 0 ? 0 : Math.round(pick(hash, 9, 0.15, 0.55) * 1000) / 1000,
    }
  }
}
