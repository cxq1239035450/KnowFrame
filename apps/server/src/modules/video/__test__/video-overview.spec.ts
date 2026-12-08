/**
 * @file 视频首页概览测试
 * @description 验证视频概览的核心数字、待处理事项过滤，以及发布记录按成片合并为一条动态（标题、状态计数、时间取最晚）。
 */
import {
  AppSection,
  DashboardTodoLevel,
  VideoAnalysisStatus,
  VideoGenerationStatus,
  VideoPublicationStatus,
} from '@knowframe/shared'
import {
  type RecentVideoPublication,
  type VideoOverviewStats,
  toVideoOverview,
} from '../overview/video-overview'

function stats(overrides: Partial<VideoOverviewStats> = {}): VideoOverviewStats {
  return {
    generationCount: 5,
    renderCount: 3,
    publishedCount: 2,
    publishedViews: 12345,
    analysisCount: 4,
    failedGenerationCount: 0,
    scriptedCount: 0,
    failedAnalysisCount: 0,
    failedPublicationCount: 0,
    recentGenerations: [],
    recentAnalyses: [],
    recentPublications: [],
    generationTrend: [
      { date: '2026-12-06', value: 1 },
      { date: '2026-12-07', value: 2 },
    ],
    publicationTrend: [],
    ...overrides,
  }
}

function publication(overrides: Partial<RecentVideoPublication>): RecentVideoPublication {
  return {
    id: 'p1',
    renderId: 'r1',
    title: '春季新品',
    placement: 'tiktok-feed',
    status: VideoPublicationStatus.PUBLISHED,
    publishedAt: new Date('2026-12-07T02:00:00.000Z'),
    createdAt: new Date('2026-12-07T01:00:00.000Z'),
    ...overrides,
  }
}

describe('toVideoOverview', () => {
  it('输出核心数字与近 7 天提示', () => {
    const overview = toVideoOverview(stats())
    expect(overview.metrics.map(item => [item.key, item.value])).toEqual([
      ['video.generations', 5],
      ['video.renders', 3],
      ['video.publications', 2],
      ['video.analyses', 4],
    ])
    expect(overview.metrics[0]?.hint).toBe('近 7 天 +3')
    expect(overview.metrics[2]?.hint).toBe('累计播放 12,345')
    expect(overview.todos).toEqual([])
  })

  it('只列出数量大于 0 的待处理事项', () => {
    const overview = toVideoOverview(stats({ failedAnalysisCount: 2, scriptedCount: 1 }))
    expect(overview.todos).toEqual([
      {
        key: 'video.failedAnalyses',
        section: AppSection.VIDEO_ANALYSIS,
        label: '2 个视频分析失败',
        count: 2,
        level: DashboardTodoLevel.ERROR,
      },
      {
        key: 'video.scripted',
        section: AppSection.VIDEO_STUDIO,
        label: '1 个脚本待渲染成片',
        count: 1,
        level: DashboardTodoLevel.INFO,
      },
    ])
  })

  it('生成与分析动态带状态，生成没有标题时用输入摘要', () => {
    const overview = toVideoOverview(
      stats({
        recentGenerations: [
          {
            id: 'g1',
            title: null,
            inputText: '  一段很长的输入文本，用来说明这次视频生成想表达的内容和重点卖点  ',
            status: VideoGenerationStatus.RENDERED,
            createdAt: new Date('2026-12-07T00:00:00.000Z'),
          },
        ],
        recentAnalyses: [
          {
            id: 'a1',
            title: '竞品视频',
            status: VideoAnalysisStatus.FAILED,
            createdAt: new Date('2026-12-06T00:00:00.000Z'),
          },
        ],
      }),
    )
    expect(overview.activities.map(item => item.description)).toEqual([
      '一段很长的输入文本，用来说明这次视频生成想表达的内容和重点卖… · 已出成片',
      '竞品视频 · 分析失败',
    ])
  })

  it('同一成片的多条发布合并为一条动态', () => {
    const overview = toVideoOverview(
      stats({
        recentPublications: [
          publication({
            id: 'p3',
            placement: 'youtube-shorts',
            status: VideoPublicationStatus.FAILED,
            publishedAt: null,
            createdAt: new Date('2026-12-07T03:00:00.000Z'),
          }),
          publication({ id: 'p2', placement: 'instagram-reels' }),
          publication({ id: 'p1' }),
          publication({
            id: 'p0',
            renderId: 'r0',
            title: null,
            placement: 'facebook-reels',
            publishedAt: new Date('2026-12-05T00:00:00.000Z'),
          }),
        ],
      }),
    )
    expect(overview.activities).toEqual([
      {
        id: 'video-publication-r1-p3',
        section: AppSection.VIDEO_STUDIO,
        title: '发布到 3 个投放位置',
        description: '春季新品 · 已发布 2、发布失败 1',
        occurredAt: '2026-12-07T03:00:00.000Z',
      },
      {
        id: 'video-publication-r0-p0',
        section: AppSection.VIDEO_STUDIO,
        title: '发布到 Facebook Reels 短视频',
        description: '未命名成片 · 已发布',
        occurredAt: '2026-12-05T00:00:00.000Z',
      },
    ])
  })
})
