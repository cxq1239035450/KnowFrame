/**
 * @file 爆款内容结果规范化测试
 * @description 验证版位以链接形态识别为准（标注错误但属于本次版位时纠正；标注为 Shorts 的 watch / youtu.be 链接在只要求 Shorts 时改写为 Shorts 链接），丢弃不是本次版位的链接、编造链接、空标题与内容标签不足下限的条目，互动数据只接受整数（拿不到为 null，不换算），时长图文帖为 null，Hashtag 规范化去重，账号链接不属于该平台时置空，数据依据缺省为搜索摘录，按归一化链接去重并截断条数，以及非列表或全部不合格时抛出 SocialVideosError。
 */
import { SocialPlacement, SocialPlatform, SocialVideoSource } from '@knowframe/shared'
import {
  normalizeSocialVideos,
  SocialVideosError,
  toContentTags,
  toHashtags,
  toMetric,
} from '../social/social-normalize'

const options = {
  placements: [SocialPlacement.TIKTOK_FEED, SocialPlacement.YOUTUBE_SHORTS],
  maxVideos: 10,
}

const TAGS = Array.from({ length: 10 }, (_, index) => `标签${index + 1}`)

const raw = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  placement: SocialPlacement.TIKTOK_FEED,
  url: 'https://www.tiktok.com/@brand/video/1?utm_source=x',
  accountName: '  brand  ',
  accountUrl: 'https://www.tiktok.com/@brand',
  title: ' 标题 ',
  description: '描述',
  publishedAt: '2026-01-02T03:04:05+08:00',
  durationSec: 31,
  hookSummary: ' 开头停电 ',
  hashtags: ['camping', '#Camping', '#outdoor'],
  contentTags: TAGS,
  views: 1200,
  likes: '3,400',
  comments: '1.2M',
  shares: null,
  sampleComments: ['  好看  ', '', 42, 'a', 'b', 'c', 'd', 'e'],
  popularityReason: '开头展示效果',
  ...overrides,
})

describe('normalizeSocialVideos', () => {
  it('规整合格条目：链接去跟踪参数、互动数据不换算、评论去空截断、时间转 ISO', () => {
    const result = normalizeSocialVideos({ videos: [raw()] }, options)
    expect(result.received).toBe(1)
    expect(result.problems).toEqual([])
    expect(result.videos[0]).toMatchObject({
      placement: SocialPlacement.TIKTOK_FEED,
      platform: SocialPlatform.TIKTOK,
      url: 'https://www.tiktok.com/@brand/video/1',
      accountName: 'brand',
      accountUrl: 'https://www.tiktok.com/@brand',
      title: '标题',
      publishedAt: '2026-01-01T19:04:05.000Z',
      durationSec: 31,
      hookSummary: '开头停电',
      hashtags: ['#camping', '#outdoor'],
      contentTags: TAGS,
      views: 1200,
      likes: 3400,
      comments: null,
      shares: null,
      sampleComments: ['好看', 'a', 'b', 'c', 'd'],
      dataSource: SocialVideoSource.SEARCH,
    })
    expect(result.videos[0]!.urlKey).toMatch(/^[0-9a-f]{64}$/)
  })

  it('数据依据只认可明确的 page，其余按搜索摘录处理', () => {
    const result = normalizeSocialVideos(
      {
        videos: [
          raw({ dataSource: 'page' }),
          raw({ url: 'https://www.tiktok.com/@brand/video/2', dataSource: 'opened' }),
        ],
      },
      options,
    )
    expect(result.videos.map(video => video.dataSource)).toEqual([
      SocialVideoSource.PAGE,
      SocialVideoSource.SEARCH,
    ])
  })

  it('版位按链接识别：标注错误时纠正，不是本次版位的链接、空标题、标签不足时丢弃', () => {
    const result = normalizeSocialVideos(
      {
        videos: [
          raw(),
          raw({
            placement: SocialPlacement.TIKTOK_FEED,
            url: 'https://www.youtube.com/shorts/abcdefghijk',
          }),
          raw({ url: 'https://www.youtube.com/watch?v=abcdefghijk' }),
          raw({ url: 'https://www.instagram.com/reel/abc' }),
          raw({ url: 'https://www.tiktok.com/@brand/video/2', title: '  ' }),
          raw({ url: 'https://www.tiktok.com/@brand/video/3', contentTags: ['露营', '露营'] }),
          'oops',
        ],
      },
      options,
    )
    expect(result.videos.map(video => video.placement)).toEqual([
      SocialPlacement.TIKTOK_FEED,
      SocialPlacement.YOUTUBE_SHORTS,
    ])
    expect(result.videos[1]!.platform).toBe(SocialPlatform.YOUTUBE)
    expect(result.problems).toHaveLength(5)
    expect(result.problems[0]).toContain('链接不是要求版位的单条内容')
    expect(result.problems[3]).toContain('内容标签不足')
  })

  it('标注为 Shorts 的 watch / youtu.be 链接改写为 Shorts 链接；同时要求 YouTube 视频时按链接识别', () => {
    const items = [
      raw({
        placement: SocialPlacement.YOUTUBE_SHORTS,
        url: 'https://www.youtube.com/watch?v=abc',
      }),
      raw({ placement: SocialPlacement.YOUTUBE_SHORTS, url: 'https://youtu.be/def' }),
    ]
    const result = normalizeSocialVideos({ videos: items }, options)
    expect(result.videos.map(video => [video.placement, video.url])).toEqual([
      [SocialPlacement.YOUTUBE_SHORTS, 'https://www.youtube.com/shorts/abc'],
      [SocialPlacement.YOUTUBE_SHORTS, 'https://www.youtube.com/shorts/def'],
    ])
    const both = normalizeSocialVideos(
      { videos: items },
      { ...options, placements: [SocialPlacement.YOUTUBE_SHORTS, SocialPlacement.YOUTUBE_VIDEO] },
    )
    expect(both.videos.map(video => video.placement)).toEqual([
      SocialPlacement.YOUTUBE_VIDEO,
      SocialPlacement.YOUTUBE_VIDEO,
    ])
  })

  it('图文帖时长为 null，非整数时长为 null', () => {
    const result = normalizeSocialVideos(
      {
        videos: [
          raw({ url: 'https://www.instagram.com/p/abc', durationSec: 15 }),
          raw({ url: 'https://www.tiktok.com/@brand/video/9', durationSec: 12.5 }),
        ],
      },
      { ...options, placements: [SocialPlacement.INSTAGRAM_POST, SocialPlacement.TIKTOK_FEED] },
    )
    expect(result.videos.map(video => video.durationSec)).toEqual([null, null])
  })

  it('账号链接不属于该平台时置空；同一内容的不同分享链接只保留一条；按上限截断', () => {
    const result = normalizeSocialVideos(
      {
        videos: [
          raw({ accountUrl: 'https://evil.example.com/@brand' }),
          raw({ url: 'http://m.tiktok.com/@brand/video/1' }),
          raw({ url: 'https://www.tiktok.com/@brand/video/2' }),
          raw({ url: 'https://www.tiktok.com/@brand/video/3' }),
        ],
      },
      { ...options, maxVideos: 2 },
    )
    expect(result.videos.map(video => video.url)).toEqual([
      'https://www.tiktok.com/@brand/video/1',
      'https://www.tiktok.com/@brand/video/2',
    ])
    expect(result.videos[0]!.accountUrl).toBeNull()
  })

  it('空列表合法；不是列表或全部不合格时抛出 SocialVideosError', () => {
    expect(normalizeSocialVideos({ videos: [] }, options).videos).toEqual([])
    expect(() => normalizeSocialVideos({ items: [] }, options)).toThrow(SocialVideosError)
    expect(() =>
      normalizeSocialVideos({ videos: [raw({ url: 'https://fake.example.com/v/1' })] }, options),
    ).toThrow(SocialVideosError)
  })
})

describe('toMetric', () => {
  it('只接受非负整数与纯数字字符串', () => {
    expect(toMetric(0)).toBe(0)
    expect(toMetric('12,345')).toBe(12345)
    expect(toMetric('1.2万')).toBeNull()
    expect(toMetric(-1)).toBeNull()
    expect(toMetric(1.5)).toBeNull()
    expect(toMetric(undefined)).toBeNull()
  })
})

describe('toContentTags / toHashtags', () => {
  it('内容标签去 #、去空、去重；Hashtag 补 #、忽略大小写去重', () => {
    expect(toContentTags(['#露营', '露营', ' ', 3, '开箱'])).toEqual(['露营', '开箱'])
    expect(toContentTags('露营')).toEqual([])
    expect(toHashtags(['camping', '#CAMPING', 1, '#vanlife'])).toEqual(['#camping', '#vanlife'])
  })
})
