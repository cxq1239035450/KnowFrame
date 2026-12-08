/**
 * @file 发布数据计算测试
 * @description 验证互动率计算与校验（播放为 0 时为 0）、数据过期判定，以及汇总只统计已发布且同步过数据的记录、完播率按播放加权。
 */
import { type VideoPublicationMetrics, VideoPublicationStatus } from '@knowframe/shared'
import {
  isMetricsStale,
  summarizePublications,
  toPublicationMetrics,
} from '../publish/publication-metrics'

const raw = {
  views: 1000,
  likes: 50,
  comments: 10,
  shares: 5,
  saves: 15,
  followersGained: 3,
  avgWatchSec: 8.5,
  completionRate: 0.4,
}

const metrics = (patch: Partial<VideoPublicationMetrics>): VideoPublicationMetrics => ({
  ...toPublicationMetrics(raw),
  ...patch,
})

describe('toPublicationMetrics', () => {
  it('互动率 =（点赞 + 评论 + 分享 + 收藏）/ 播放，播放为 0 时为 0', () => {
    expect(toPublicationMetrics(raw).engagementRate).toBe(0.08)
    expect(toPublicationMetrics({ ...raw, views: 0, likes: 0 }).engagementRate).toBe(0)
  })

  it('拒绝不合法的平台数据', () => {
    expect(() => toPublicationMetrics({ ...raw, views: -1 })).toThrow()
    expect(() => toPublicationMetrics({ ...raw, completionRate: 1.5 })).toThrow()
  })
})

describe('isMetricsStale', () => {
  const now = new Date('2026-01-01T00:10:00.000Z')
  it('从未同步或超过指定分钟数视为过期', () => {
    expect(isMetricsStale(null, now, 10)).toBe(true)
    expect(isMetricsStale(new Date('2026-01-01T00:00:00.000Z'), now, 10)).toBe(true)
    expect(isMetricsStale(new Date('2026-01-01T00:00:01.000Z'), now, 10)).toBe(false)
  })
})

describe('summarizePublications', () => {
  it('按状态计数，数据只统计已发布且同步过的记录，完播率按播放加权', () => {
    const stats = summarizePublications([
      {
        status: VideoPublicationStatus.PUBLISHED,
        metrics: metrics({ views: 1000, completionRate: 0.5 }),
      },
      {
        status: VideoPublicationStatus.PUBLISHED,
        metrics: metrics({ views: 3000, likes: 150, completionRate: 0.1 }),
      },
      { status: VideoPublicationStatus.PUBLISHED, metrics: null },
      { status: VideoPublicationStatus.FAILED, metrics: metrics({ views: 99_999 }) },
      { status: VideoPublicationStatus.PUBLISHING, metrics: null },
    ])
    expect(stats).toMatchObject({
      total: 5,
      published: 3,
      publishing: 1,
      failed: 1,
      views: 4000,
      likes: 200,
      comments: 20,
      followersGained: 6,
      completionRate: 0.2,
    })
    expect(stats.engagementRate).toBe(Number(((200 + 20 + 10 + 30) / 4000).toFixed(4)))
  })

  it('没有数据时互动率为 0、完播率为 null', () => {
    expect(summarizePublications([])).toMatchObject({
      total: 0,
      views: 0,
      engagementRate: 0,
      completionRate: null,
    })
  })
})
