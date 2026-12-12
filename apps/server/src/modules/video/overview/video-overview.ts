/**
 * @file 视频首页概览
 * @description 把视频模块的统计数据组装为首页看板的概览（纯函数）：核心数字（视频生成、成片、已发布与累计播放、视频分析）、失败与待渲染及评分异常事项、最近的生成 / 分析动态与按成片合并的发布动态、近 7 天生成与发布趋势，以及视频脚本与分析的 Bot 评分表健康度统计。
 */
import {
  AppSection,
  type DashboardActivity,
  type DashboardOverview,
  type DashboardTodo,
  DashboardTodoLevel,
  type DashboardTrendPoint,
  EMPTY_CANDIDATE_AUDIT,
  PUBLISH_PLACEMENTS,
  type PublishPlacement,
  type Scorecard,
  summarizeScorecards,
  VideoAnalysisStatus,
  VideoGenerationStatus,
  VideoPublicationStatus,
} from '@knowframe/shared'
import { sumPoints } from '@utils/day-range.util'

export interface VideoOverviewStats {
  generationCount: number
  renderCount: number
  publishedCount: number
  publishedViews: number
  analysisCount: number
  failedGenerationCount: number
  scriptedCount: number
  failedAnalysisCount: number
  failedPublicationCount: number
  recentGenerations: readonly RecentVideoGeneration[]
  recentAnalyses: readonly RecentVideoAnalysis[]
  recentPublications: readonly RecentVideoPublication[]
  scorecards?: readonly (Scorecard | null)[]
  generationTrend: DashboardTrendPoint[]
  publicationTrend: DashboardTrendPoint[]
}

export interface RecentVideoGeneration {
  id: string
  title: string | null
  inputText: string | null
  status: VideoGenerationStatus
  createdAt: Date
}

export interface RecentVideoAnalysis {
  id: string
  title: string
  status: VideoAnalysisStatus
  createdAt: Date
}

export interface RecentVideoPublication {
  id: string
  renderId: string
  title: string | null
  placement: PublishPlacement
  status: VideoPublicationStatus
  publishedAt: Date | null
  createdAt: Date
}

const GENERATION_STATUS_LABELS: Record<VideoGenerationStatus, string> = {
  [VideoGenerationStatus.PENDING]: '等待中',
  [VideoGenerationStatus.SCRIPTING]: '编写脚本中',
  [VideoGenerationStatus.SCRIPTED]: '脚本已完成',
  [VideoGenerationStatus.CLIPS_READY]: '待剪辑',
  [VideoGenerationStatus.RENDERING]: '渲染中',
  [VideoGenerationStatus.COMPOSING]: '合成中',
  [VideoGenerationStatus.RENDERED]: '已出成片',
  [VideoGenerationStatus.FAILED]: '失败',
}

const ANALYSIS_STATUS_LABELS: Record<VideoAnalysisStatus, string> = {
  [VideoAnalysisStatus.PENDING]: '等待中',
  [VideoAnalysisStatus.ANALYZING]: '分析中',
  [VideoAnalysisStatus.ANALYZED]: '已完成',
  [VideoAnalysisStatus.FAILED]: '分析失败',
}

const PUBLICATION_STATUS_LABELS: Record<VideoPublicationStatus, string> = {
  [VideoPublicationStatus.PUBLISHING]: '发布中',
  [VideoPublicationStatus.PUBLISHED]: '已发布',
  [VideoPublicationStatus.FAILED]: '发布失败',
}

const PLACEMENT_LABELS = new Map(PUBLISH_PLACEMENTS.map(item => [item.id, item.label]))

const EXCERPT_CHARS = 30

function excerpt(text: string): string {
  const chars = Array.from(text.trim().replace(/\s+/g, ' '))
  return chars.length > EXCERPT_CHARS
    ? `${chars.slice(0, EXCERPT_CHARS).join('')}…`
    : chars.join('')
}

function generationActivity(item: RecentVideoGeneration): DashboardActivity {
  const name = item.title || (item.inputText ? excerpt(item.inputText) : '') || '未命名'
  return {
    id: `video-generation-${item.id}`,
    section: AppSection.VIDEO_STUDIO,
    title: '视频生成',
    description: `${name} · ${GENERATION_STATUS_LABELS[item.status]}`,
    occurredAt: item.createdAt.toISOString(),
  }
}

function analysisActivity(item: RecentVideoAnalysis): DashboardActivity {
  return {
    id: `video-analysis-${item.id}`,
    section: AppSection.VIDEO_ANALYSIS,
    title: '视频分析',
    description: `${item.title} · ${ANALYSIS_STATUS_LABELS[item.status]}`,
    occurredAt: item.createdAt.toISOString(),
  }
}

const publishedAtOf = (item: RecentVideoPublication): Date => item.publishedAt ?? item.createdAt

/** 一次发布常同时投放多个位置，按成片合并为一条动态；输入按时间倒序 */
function publicationActivities(items: readonly RecentVideoPublication[]): DashboardActivity[] {
  const groups = new Map<string, RecentVideoPublication[]>()
  for (const item of items) groups.set(item.renderId, [...(groups.get(item.renderId) ?? []), item])
  return [...groups.values()].map(group => {
    const [latest] = group as [RecentVideoPublication, ...RecentVideoPublication[]]
    const title =
      group.length === 1
        ? `发布到 ${PLACEMENT_LABELS.get(latest.placement) ?? latest.placement}`
        : `发布到 ${group.length} 个投放位置`
    const counts = Object.values(VideoPublicationStatus)
      .map(status => [status, group.filter(item => item.status === status).length] as const)
      .filter(([, count]) => count > 0)
      .map(([status, count]) =>
        group.length === 1
          ? PUBLICATION_STATUS_LABELS[status]
          : `${PUBLICATION_STATUS_LABELS[status]} ${count}`,
      )
    return {
      id: `video-publication-${latest.renderId}-${latest.id}`,
      section: AppSection.VIDEO_STUDIO,
      title,
      description: `${latest.title || '未命名成片'} · ${counts.join('、')}`,
      occurredAt: new Date(
        Math.max(...group.map(item => publishedAtOf(item).getTime())),
      ).toISOString(),
    }
  })
}

export function toVideoOverview(stats: VideoOverviewStats): DashboardOverview {
  const scorecardAudit = summarizeScorecards(stats.scorecards ?? [])
  const todoSpecs: Array<[string, AppSection, number, string, DashboardTodoLevel]> = [
    [
      'video.failedGenerations',
      AppSection.VIDEO_STUDIO,
      stats.failedGenerationCount,
      '个视频生成失败',
      DashboardTodoLevel.ERROR,
    ],
    [
      'video.failedPublications',
      AppSection.VIDEO_STUDIO,
      stats.failedPublicationCount,
      '条发布失败',
      DashboardTodoLevel.ERROR,
    ],
    [
      'video.failedAnalyses',
      AppSection.VIDEO_ANALYSIS,
      stats.failedAnalysisCount,
      '个视频分析失败',
      DashboardTodoLevel.ERROR,
    ],
    [
      'video.anomalousReviews',
      AppSection.VIDEO_STUDIO,
      scorecardAudit.anomaly,
      '张视频脚本/分析 Bot 评分表存在逻辑异常',
      DashboardTodoLevel.WARNING,
    ],
    [
      'video.scripted',
      AppSection.VIDEO_STUDIO,
      stats.scriptedCount,
      '个脚本待渲染成片',
      DashboardTodoLevel.INFO,
    ],
  ]
  const todos: DashboardTodo[] = todoSpecs
    .filter(([, , count]) => count > 0)
    .map(([key, section, count, label, level]) => ({
      key,
      section,
      label: `${count} ${label}`,
      count,
      level,
    }))
  return {
    metrics: [
      {
        key: 'video.generations',
        section: AppSection.VIDEO_STUDIO,
        label: '视频生成',
        value: stats.generationCount,
        hint: `近 7 天 +${sumPoints(stats.generationTrend)}`,
      },
      {
        key: 'video.renders',
        section: AppSection.VIDEO_STUDIO,
        label: '成片',
        value: stats.renderCount,
        hint: null,
      },
      {
        key: 'video.publications',
        section: AppSection.VIDEO_STUDIO,
        label: '已发布',
        value: stats.publishedCount,
        hint: `累计播放 ${stats.publishedViews.toLocaleString('zh-CN')}`,
      },
      {
        key: 'video.analyses',
        section: AppSection.VIDEO_ANALYSIS,
        label: '视频分析',
        value: stats.analysisCount,
        hint: null,
      },
    ],
    todos,
    activities: [
      ...stats.recentGenerations.map(generationActivity),
      ...stats.recentAnalyses.map(analysisActivity),
      ...publicationActivities(stats.recentPublications),
    ],
    trends: [
      {
        key: 'video.generations',
        section: AppSection.VIDEO_STUDIO,
        label: '新建视频生成',
        points: stats.generationTrend,
      },
      {
        key: 'video.publications',
        section: AppSection.VIDEO_STUDIO,
        label: '成功发布',
        points: stats.publicationTrend,
      },
    ],
    scorecardAudit,
    candidateAudit: EMPTY_CANDIDATE_AUDIT,
  }
}
