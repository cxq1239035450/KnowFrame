/**
 * @file 发布记录展示与表单测试
 * @description 验证状态标签（含已中断）、可否重新发布、投放位置展示名、百分比格式、发布对话框的投放位置可选状态、提交请求构造与校验、提交结果提示、轮询判断、成片列表的发布状态汇总，以及趋势图的指标取值与坐标计算。
 */
import type { VideoPublication, VideoPublicationMetricPoint } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildChartPoints,
  buildPlacementChoices,
  buildPublishRequest,
  canRetryPublication,
  describeCreateResult,
  formatPercent,
  metricValue,
  placementLabel,
  publicationStatusBadge,
  shouldPollPublications,
  summarizeRenderPublications,
  toSvgPath,
} from './video-publication'

const RENDER_ID = '11111111-1111-4111-8111-111111111111'

const make = (patch: Partial<VideoPublication>): VideoPublication => ({
  id: '22222222-2222-4222-8222-222222222222',
  renderId: RENDER_ID,
  generationId: null,
  title: '阀门',
  platform: 'tiktok',
  placement: 'tiktok-feed',
  market: 'us',
  caption: '',
  hashtags: [],
  status: 'published',
  error: null,
  publisherEngine: 'mock',
  externalId: 'mock-1',
  externalUrl: 'https://www.tiktok.com/@a/video/1',
  publishedAt: '2026-01-01T00:00:00.000Z',
  metrics: null,
  metricsUpdatedAt: null,
  attempt: 1,
  running: false,
  interrupted: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...patch,
})

const metrics = (views: number) => ({
  views,
  likes: 10,
  comments: 2,
  shares: 3,
  saves: 5,
  followersGained: 1,
  avgWatchSec: 6,
  completionRate: 0.3,
  engagementRate: 0.02,
})

describe('发布状态', () => {
  it('发布中但队列已没有任务显示为已中断，可以重新发布', () => {
    const interrupted = make({ status: 'publishing', interrupted: true })
    expect(publicationStatusBadge(interrupted).label).toBe('已中断')
    expect(canRetryPublication(interrupted)).toBe(true)
    expect(publicationStatusBadge(make({ status: 'publishing', running: true })).label).toBe(
      '发布中',
    )
    expect(canRetryPublication(make({ status: 'publishing', running: true }))).toBe(false)
    expect(canRetryPublication(make({ status: 'failed' }))).toBe(true)
    expect(canRetryPublication(make({}))).toBe(false)
  })

  it('有记录在发布中时才轮询', () => {
    expect(shouldPollPublications(undefined)).toBe(false)
    expect(shouldPollPublications([make({})])).toBe(false)
    expect(shouldPollPublications([make({}), make({ status: 'publishing', running: true })])).toBe(
      true,
    )
  })
})

describe('展示格式', () => {
  it('投放位置显示为“平台 · 位置”，不重复平台名', () => {
    expect(placementLabel('youtube-shorts')).toMatch(/^YouTube · /)
    expect(placementLabel('youtube-shorts')).not.toMatch(/^YouTube · YouTube/)
  })

  it('百分比保留指定位数，空值显示占位符', () => {
    expect(formatPercent(0.1234)).toBe('12.3%')
    expect(formatPercent(0.1234, 2)).toBe('12.34%')
    expect(formatPercent(null)).toBe('—')
  })
})

describe('buildPlacementChoices', () => {
  it('按平台分组；已发布或发布中的不可选，失败或中断的可以再选', () => {
    const groups = buildPlacementChoices([
      make({ placement: 'tiktok-feed' }),
      make({ placement: 'tiktok-stories', status: 'failed' }),
      make({ placement: 'youtube-shorts', status: 'publishing', running: true }),
      make({ placement: 'youtube-video', status: 'publishing', interrupted: true }),
    ])
    expect(groups.map(group => group.platform)).toEqual([
      'TikTok',
      'YouTube',
      'Facebook',
      'Instagram',
    ])
    const choices = groups.flatMap(group => group.choices)
    expect(choices).toHaveLength(8)
    const disabled = choices.filter(choice => choice.disabled).map(choice => choice.value)
    expect(disabled).toEqual(['tiktok-feed', 'youtube-shorts'])
    expect(choices.find(choice => choice.value === 'tiktok-stories')?.existing?.status).toBe(
      'failed',
    )
  })
})

describe('buildPublishRequest', () => {
  it('规范化 Hashtag 并去重投放位置', () => {
    const result = buildPublishRequest(RENDER_ID, {
      placements: ['tiktok-feed', 'tiktok-feed', 'instagram-reels'],
      caption: '  文案 ',
      hashtags: ['valve', '#Valve'],
    })
    expect(result).toEqual({
      ok: true,
      value: {
        renderId: RENDER_ID,
        placements: ['tiktok-feed', 'instagram-reels'],
        caption: '文案',
        hashtags: expect.arrayContaining(['#valve']),
      },
    })
  })

  it('没有选择投放位置时返回错误', () => {
    const result = buildPublishRequest(RENDER_ID, { placements: [], caption: '', hashtags: [] })
    expect(result).toEqual({ ok: false, error: '至少选择一个投放位置' })
  })
})

describe('describeCreateResult', () => {
  it('分别说明已提交与未重复提交的投放位置', () => {
    expect(
      describeCreateResult({ items: [], submitted: ['tiktok-feed'], existing: ['youtube-shorts'] }),
    ).toMatch(/^已提交 1 个投放位置；YouTube · .+ 已发布或正在发布，未重复提交$/)
    expect(describeCreateResult({ items: [], submitted: [], existing: [] })).toBe(
      '没有需要发布的投放位置',
    )
  })
})

describe('趋势图', () => {
  const point = (iso: string, views: number): VideoPublicationMetricPoint => ({
    capturedAt: iso,
    metrics: metrics(views),
  })
  const box = { width: 120, height: 60, padding: 10 }

  it('互动 = 点赞 + 评论 + 分享 + 收藏', () => {
    expect(metricValue(metrics(100), 'interactions')).toBe(20)
    expect(metricValue(metrics(100), 'views')).toBe(100)
  })

  it('横轴按时间等比例，纵轴从 0 到最大值', () => {
    const points = buildChartPoints(
      [
        point('2026-01-01T00:00:00.000Z', 0),
        point('2026-01-01T00:01:00.000Z', 50),
        point('2026-01-01T00:04:00.000Z', 100),
      ],
      'views',
      box,
    )
    expect(points.map(p => [p.x, p.y])).toEqual([
      [10, 50],
      [35, 30],
      [110, 10],
    ])
    expect(toSvgPath(points)).toBe('M10.0,50.0 L35.0,30.0 L110.0,10.0')
  })

  it('只有一个点时居中；最大值为 0 时画在底部；没有点返回空', () => {
    expect(buildChartPoints([point('2026-01-01T00:00:00.000Z', 0)], 'views', box)).toEqual([
      { x: 60, y: 50, value: 0, capturedAt: '2026-01-01T00:00:00.000Z' },
    ])
    expect(buildChartPoints([], 'views', box)).toEqual([])
  })
})

describe('summarizeRenderPublications', () => {
  it('没有记录时为未发布，有在发布的优先显示发布中', () => {
    expect(summarizeRenderPublications([]).label).toBe('未发布')
    expect(
      summarizeRenderPublications([make({}), make({ status: 'publishing', running: true })]).label,
    ).toBe('发布中')
  })

  it('按已发布的投放位置计数，全部失败或中断时为发布失败', () => {
    expect(summarizeRenderPublications([make({}), make({ status: 'failed' }), make({})])).toEqual({
      label: '已发布 2 处',
      color: 'success',
    })
    expect(
      summarizeRenderPublications([
        make({ status: 'failed' }),
        make({ status: 'publishing', interrupted: true }),
      ]).label,
    ).toBe('发布失败')
  })
})
