/**
 * @file 视频发布 schema 测试
 * @description 验证发布请求（投放位置去重、文案与 Hashtag 规范化）、发布数据列表查询默认值、手动同步请求与发布记录对合法与非法样例的校验结果，保证前后端契约稳定。
 */
import { describe, expect, it } from 'vitest'
import {
  CreateVideoPublicationsRequestSchema,
  SyncVideoPublicationMetricsRequestSchema,
  VIDEO_MAX_PUBLISH_COPY,
  VIDEO_PUBLICATION_SYNC_MAX_IDS,
  VideoPublicationListQuerySchema,
  VideoPublicationSchema,
  VideoPublicationSort,
} from '../index'

const RENDER_ID = '0b8f3c1e-2d4a-4c6b-9e8f-1a2b3c4d5e6f'
const PUBLICATION_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

describe('CreateVideoPublicationsRequestSchema', () => {
  it('投放位置去重，文案去空白，Hashtag 补 # 并去重', () => {
    expect(
      CreateVideoPublicationsRequestSchema.parse({
        renderId: RENDER_ID,
        placements: ['tiktok-feed', 'youtube-shorts', 'tiktok-feed'],
        caption: '  Quarter turn shutoff  ',
        hashtags: ['valve', '#Valve', '#plumbing'],
      }),
    ).toEqual({
      renderId: RENDER_ID,
      placements: ['tiktok-feed', 'youtube-shorts'],
      caption: 'Quarter turn shutoff',
      hashtags: ['#valve', '#plumbing'],
    })
  })

  it('文案与 Hashtag 可以不传，由服务端取生成任务的发布文案', () => {
    const parsed = CreateVideoPublicationsRequestSchema.parse({
      renderId: RENDER_ID,
      placements: ['instagram-reels'],
    })
    expect(parsed.caption).toBeUndefined()
    expect(parsed.hashtags).toBeUndefined()
  })

  it('拒绝空投放位置、未知投放位置、非 uuid 成片与超长文案', () => {
    const base = { renderId: RENDER_ID, placements: ['tiktok-feed'] }
    expect(
      CreateVideoPublicationsRequestSchema.safeParse({ ...base, placements: [] }).success,
    ).toBe(false)
    expect(
      CreateVideoPublicationsRequestSchema.safeParse({ ...base, placements: ['snapchat'] }).success,
    ).toBe(false)
    expect(CreateVideoPublicationsRequestSchema.safeParse({ ...base, renderId: 'x' }).success).toBe(
      false,
    )
    expect(
      CreateVideoPublicationsRequestSchema.safeParse({
        ...base,
        caption: 'a'.repeat(VIDEO_MAX_PUBLISH_COPY + 1),
      }).success,
    ).toBe(false)
  })
})

describe('VideoPublicationListQuerySchema', () => {
  it('默认第一页、按最近排序，查询字符串数字与逗号分隔的 renderIds 被转换', () => {
    expect(VideoPublicationListQuerySchema.parse({ page: '2', pageSize: '10' })).toEqual({
      page: 2,
      pageSize: 10,
      sort: VideoPublicationSort.RECENT,
    })
    expect(
      VideoPublicationListQuerySchema.parse({ renderIds: `${RENDER_ID}, ${PUBLICATION_ID}` })
        .renderIds,
    ).toEqual([RENDER_ID, PUBLICATION_ID])
  })

  it('拒绝未知的排序与状态', () => {
    expect(VideoPublicationListQuerySchema.safeParse({ sort: 'likes' }).success).toBe(false)
    expect(VideoPublicationListQuerySchema.safeParse({ status: 'done' }).success).toBe(false)
  })
})

describe('SyncVideoPublicationMetricsRequestSchema', () => {
  it('ids 可省略，staleOnly 默认 false', () => {
    expect(SyncVideoPublicationMetricsRequestSchema.parse({})).toEqual({ staleOnly: false })
  })

  it('拒绝空 ids 与超过上限的 ids', () => {
    expect(SyncVideoPublicationMetricsRequestSchema.safeParse({ ids: [] }).success).toBe(false)
    const ids = Array.from({ length: VIDEO_PUBLICATION_SYNC_MAX_IDS + 1 }, () => PUBLICATION_ID)
    expect(SyncVideoPublicationMetricsRequestSchema.safeParse({ ids }).success).toBe(false)
  })
})

describe('VideoPublicationSchema', () => {
  const publication = {
    id: PUBLICATION_ID,
    renderId: RENDER_ID,
    generationId: null,
    title: 'Ball valve',
    platform: 'youtube',
    placement: 'youtube-shorts',
    market: 'us',
    caption: 'Quarter turn',
    hashtags: ['#valve'],
    status: 'published',
    error: null,
    publisherEngine: 'mock',
    externalId: 'mock-yt-1',
    externalUrl: 'https://www.youtube.com/shorts/abc',
    publishedAt: '2026-12-07T00:00:00.000Z',
    metrics: {
      views: 100,
      likes: 5,
      comments: 1,
      shares: 1,
      saves: 2,
      followersGained: 0,
      avgWatchSec: 7.5,
      completionRate: 0.4,
      engagementRate: 0.09,
    },
    metricsUpdatedAt: '2026-12-07T01:00:00.000Z',
    attempt: 1,
    running: false,
    interrupted: false,
    createdAt: '2026-12-07T00:00:00.000Z',
    updatedAt: '2026-12-07T01:00:00.000Z',
  }

  it('接受完整的发布记录', () => {
    expect(VideoPublicationSchema.safeParse(publication).success).toBe(true)
  })

  it('拒绝超出 0–1 的完播率与负数播放', () => {
    expect(
      VideoPublicationSchema.safeParse({
        ...publication,
        metrics: { ...publication.metrics, completionRate: 1.2 },
      }).success,
    ).toBe(false)
    expect(
      VideoPublicationSchema.safeParse({
        ...publication,
        metrics: { ...publication.metrics, views: -1 },
      }).success,
    ).toBe(false)
  })
})
