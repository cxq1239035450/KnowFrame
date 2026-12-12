/**
 * @file 爆款内容自动拆解派发测试
 * @description 验证收到 intel.social.collected 事件后逐条发起分析、一条失败不影响其他内容、派发出错只记日志不抛出。
 */
import { Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import {
  type SocialVideo,
  SocialPlacement,
  SocialPlatform,
  SocialVideoSource,
  VideoAnalysisAspect,
} from '@knowframe/shared'
import { IntelEvent, type IntelSocialCollectedEvent } from '@modules/intel/intel.events'
import { SocialBreakdownDispatchService } from '../automation/social-breakdown-dispatch.service'

const VIDEO_ID = '11111111-1111-4111-8111-111111111111'

const socialVideo = (overrides: Partial<SocialVideo> = {}): SocialVideo => ({
  id: VIDEO_ID,
  topicId: null,
  topicName: null,
  platform: SocialPlatform.TIKTOK,
  placement: SocialPlacement.TIKTOK_FEED,
  market: 'us',
  language: 'en',
  url: 'https://www.tiktok.com/@brand/video/1',
  accountName: 'brand',
  accountUrl: null,
  title: '户外电源露营实测',
  description: 'd'.repeat(6000),
  publishedAt: '2026-05-01T00:00:00.000Z',
  durationSec: 30,
  hookSummary: '开头展示停电场景',
  hashtags: ['#camping'],
  contentTags: ['户外'],
  metrics: { views: 100000, likes: 5000, comments: 200, shares: null },
  sampleComments: ['多少钱？'],
  popularityReason: '场景真实',
  dataSource: SocialVideoSource.PAGE,
  firstCollectionId: '22222222-2222-4222-8222-222222222222',
  lastCollectionId: '22222222-2222-4222-8222-222222222222',
  firstSeenAt: '2026-05-02T00:00:00.000Z',
  lastSeenAt: '2026-05-02T00:00:00.000Z',
  ...overrides,
})

describe('SocialBreakdownDispatchService', () => {
  const event: IntelSocialCollectedEvent = {
    collectionId: 'c1',
    newVideoIds: ['v1', 'v2', 'v3'],
    analysisAspects: [VideoAnalysisAspect.PACING],
  }
  let socialVideos: { get: jest.Mock }
  let analyses: { createFromLink: jest.Mock }
  let service: SocialBreakdownDispatchService

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    socialVideos = {
      get: jest.fn(async (id: string) =>
        socialVideo({ id: `00000000-0000-4000-8000-00000000000${id.slice(1)}` }),
      ),
    }
    analyses = { createFromLink: jest.fn(async () => ({ id: 'analysis-1' })) }
    service = new SocialBreakdownDispatchService(socialVideos as never, analyses as never)
  })

  afterEach(() => jest.restoreAllMocks())

  it('为每条新内容按链接发起分析，一条失败不影响其他内容', async () => {
    analyses.createFromLink.mockRejectedValueOnce(new Error('redis down'))
    await expect(service.dispatch(event)).resolves.toEqual({ dispatched: 2, failed: 1 })
    expect(socialVideos.get.mock.calls.map(call => call[0])).toEqual(['v1', 'v2', 'v3'])
    expect(analyses.createFromLink).toHaveBeenCalledTimes(3)
    expect(analyses.createFromLink).toHaveBeenLastCalledWith(
      expect.objectContaining({
        socialVideoId: '00000000-0000-4000-8000-000000000003',
        aspects: [VideoAnalysisAspect.PACING],
      }),
    )
  })

  it('内容不存在或链接不合规时跳过这一条', async () => {
    socialVideos.get
      .mockRejectedValueOnce(new Error('not found'))
      .mockResolvedValueOnce(socialVideo({ url: 'ftp://example.com/v' }))
    await expect(service.dispatch(event)).resolves.toEqual({ dispatched: 1, failed: 2 })
    expect(analyses.createFromLink).toHaveBeenCalledTimes(1)
  })

  it('订阅 intel.social.collected 事件，派发出错时只记日志', async () => {
    const events = new EventEmitter2()
    events.on(IntelEvent.SOCIAL_COLLECTED, (payload: IntelSocialCollectedEvent) =>
      service.onSocialCollected(payload),
    )
    jest.spyOn(service, 'dispatch').mockRejectedValueOnce(new Error('boom'))
    await expect(service.onSocialCollected(event)).resolves.toBeUndefined()
    expect(Logger.prototype.error).toHaveBeenCalled()
    await events.emitAsync(IntelEvent.SOCIAL_COLLECTED, event)
    expect(analyses.createFromLink).toHaveBeenCalledTimes(3)
  })
})
