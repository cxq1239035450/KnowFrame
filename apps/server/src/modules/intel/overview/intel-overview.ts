/**
 * @file 情报中心首页概览
 * @description 把情报中心的统计数据组装为首页看板的概览（纯函数）：核心数字（采集批次、情报资料、爆款内容、启用的行业配置）、失败与评分异常事项、最近采集批次动态、近 7 天新增资料 / 爆款内容趋势，以及批次 Bot 评分表健康度统计与供首页 Agent 使用的可执行上下文类型。
 */
import {
  AppSection,
  auditScorecard,
  type DashboardActivity,
  type DashboardOverview,
  type DashboardTodo,
  DashboardTodoLevel,
  type DashboardTrendPoint,
  EMPTY_CANDIDATE_AUDIT,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelTrigger,
  type OutputLanguage,
  type PublishMarket,
  type Scorecard,
  type SocialPlacement,
  summarizeScorecards,
} from '@knowframe/shared'
import { sumPoints } from '@utils/day-range.util'

export interface IntelOverviewStats {
  collectionCount: number
  itemCount: number
  socialVideoCount: number
  enabledTopicCount: number
  failedCollectionCount: number
  failedReviewCount: number
  failedSummaryCount: number
  failedPersonaCount: number
  recentCollections: readonly RecentIntelCollection[]
  scorecards?: readonly (Scorecard | null)[]
  itemTrend: DashboardTrendPoint[]
  socialVideoTrend: DashboardTrendPoint[]
}

export interface RecentIntelCollection {
  id: string
  kind: IntelCollectionKind
  trigger: IntelTrigger
  keywords: string[]
  hashtags: string[]
  status: IntelCollectionStatus
  itemCount: number
  newItemCount: number
  createdAt: Date
}

/** 供首页 Agent 生成采集建议的启用行业配置摘要 */
export interface AssistantIntelTopicSnapshot {
  id: string
  name: string
  keywords: string[]
  hashtags: string[]
  placements: SocialPlacement[]
  market: PublishMarket
  language: OutputLanguage | null
}

/** 供首页 Agent 诊断并建议重新校验的异常/失败采集批次摘要 */
export interface AssistantRetryableCollectionSnapshot {
  id: string
  kind: IntelCollectionKind
  terms: string[]
  reason: string
}

export interface IntelAssistantSnapshot {
  topics: AssistantIntelTopicSnapshot[]
  retryableCollections: AssistantRetryableCollectionSnapshot[]
}

export const COLLECTION_KIND_LABELS: Record<IntelCollectionKind, string> = {
  [IntelCollectionKind.NEWS]: '热点资讯采集',
  [IntelCollectionKind.SOCIAL]: '爆款内容采集',
}

const STATUS_LABELS: Record<IntelCollectionStatus, string> = {
  [IntelCollectionStatus.COLLECTING]: '采集中',
  [IntelCollectionStatus.REVIEWING]: '校验中',
  [IntelCollectionStatus.COMPLETED]: '已完成',
  [IntelCollectionStatus.FAILED]: '采集失败',
}

const TERMS_IN_ACTIVITY = 3

function toActivity(collection: RecentIntelCollection): DashboardActivity {
  const terms = [...collection.keywords, ...collection.hashtags].slice(0, TERMS_IN_ACTIVITY)
  const status =
    collection.status === IntelCollectionStatus.COMPLETED
      ? `已完成，共 ${collection.itemCount} 条（新增 ${collection.newItemCount}）`
      : STATUS_LABELS[collection.status]
  return {
    id: `intel-collection-${collection.id}`,
    section: AppSection.INTEL,
    title: `${collection.trigger === IntelTrigger.SCHEDULE ? '定时' : ''}${COLLECTION_KIND_LABELS[collection.kind]}`,
    description: `${terms.length > 0 ? terms.join('、') : '未填写关键词'} · ${status}`,
    occurredAt: collection.createdAt.toISOString(),
  }
}

/** 判断一个已采集完成的批次是否可以由助手建议重新做 Bot 校验（校验失败、后置步骤失败或评分表存在硬规则异常） */
export function buildRetryableCollectionReason(input: {
  status: IntelCollectionStatus
  kind: IntelCollectionKind
  itemCount: number
  newItemCount: number
  reviewFailed: boolean
  reviewError: string | null
  error: string | null
  reviewScorecard: Scorecard | null
}): string | null {
  if (
    input.status === IntelCollectionStatus.COLLECTING ||
    input.status === IntelCollectionStatus.FAILED
  ) {
    return null
  }
  const reviewable =
    input.kind === IntelCollectionKind.SOCIAL ? input.itemCount : input.newItemCount
  if (reviewable === 0) return null
  if (input.reviewFailed) return `Bot 校验失败：${input.reviewError ?? '未知原因'}`
  if (input.error) return input.error
  if (input.reviewScorecard) {
    const anomalies = auditScorecard(input.reviewScorecard)
    if (anomalies.length > 0) {
      return `Bot 评分表异常：${anomalies.map(item => item.message).join('；')}`
    }
  }
  return null
}

export function toIntelOverview(stats: IntelOverviewStats): DashboardOverview {
  const scorecardAudit = summarizeScorecards(stats.scorecards ?? [])
  const failures: Array<[string, number, string, DashboardTodoLevel]> = [
    [
      'intel.failedCollections',
      stats.failedCollectionCount,
      '个采集批次失败',
      DashboardTodoLevel.ERROR,
    ],
    [
      'intel.failedReviews',
      stats.failedReviewCount,
      '个采集批次 bot 校验失败',
      DashboardTodoLevel.ERROR,
    ],
    [
      'intel.failedSummaries',
      stats.failedSummaryCount,
      '个爆款规律总结失败',
      DashboardTodoLevel.ERROR,
    ],
    [
      'intel.failedPersonas',
      stats.failedPersonaCount,
      '个用户画像生成失败',
      DashboardTodoLevel.ERROR,
    ],
    [
      'intel.anomalousReviews',
      scorecardAudit.anomaly,
      '个采集批次 Bot 评分表存在打分逻辑异常',
      DashboardTodoLevel.WARNING,
    ],
  ]
  const todos: DashboardTodo[] = failures
    .filter(([, count]) => count > 0)
    .map(([key, count, label, level]) => ({
      key,
      section: AppSection.INTEL,
      label: `${count} ${label}`,
      count,
      level,
    }))
  return {
    metrics: [
      {
        key: 'intel.collections',
        section: AppSection.INTEL,
        label: '采集批次',
        value: stats.collectionCount,
        hint: null,
      },
      {
        key: 'intel.items',
        section: AppSection.INTEL,
        label: '情报资料',
        value: stats.itemCount,
        hint: `近 7 天 +${sumPoints(stats.itemTrend)}`,
      },
      {
        key: 'intel.socialVideos',
        section: AppSection.INTEL,
        label: '爆款内容',
        value: stats.socialVideoCount,
        hint: `近 7 天 +${sumPoints(stats.socialVideoTrend)}`,
      },
      {
        key: 'intel.topics',
        section: AppSection.INTEL,
        label: '启用的行业配置',
        value: stats.enabledTopicCount,
        hint: null,
      },
    ],
    todos,
    activities: stats.recentCollections.map(toActivity),
    trends: [
      {
        key: 'intel.items',
        section: AppSection.INTEL,
        label: '新增情报资料',
        points: stats.itemTrend,
      },
      {
        key: 'intel.socialVideos',
        section: AppSection.INTEL,
        label: '新发现爆款内容',
        points: stats.socialVideoTrend,
      },
    ],
    scorecardAudit,
    candidateAudit: EMPTY_CANDIDATE_AUDIT,
  }
}
