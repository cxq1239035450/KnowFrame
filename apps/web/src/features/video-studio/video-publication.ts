/**
 * @file 发布记录展示与表单
 * @description 纯函数：发布状态标签、成片在列表中的发布状态汇总、平台与投放位置展示名、百分比格式、发布对话框中各投放位置的可选状态与提交请求构造（Hashtag 按共享规则规范化与校验）、提交结果提示、是否需要轮询，以及趋势图的指标取值与坐标计算。
 */
import {
  CreateVideoPublicationsRequestSchema,
  type CreateVideoPublicationsRequest,
  type CreateVideoPublicationsResult,
  findPublishPlacement,
  findPublishPlatform,
  PUBLISH_PLACEMENTS,
  PUBLISH_PLATFORMS,
  type PublishPlacement,
  type VideoPublication,
  type VideoPublicationMetricPoint,
  type VideoPublicationMetrics,
  VideoPublicationStatus,
} from '@knowframe/shared'
import { EMPTY_VALUE } from '@/lib/format'
import type { StatusBadge } from './generation-status'
import { placementShortLabel } from './publish-options'

export const PUBLICATION_STATUS_META: Record<VideoPublicationStatus, StatusBadge> = {
  [VideoPublicationStatus.PUBLISHING]: { label: '发布中', color: 'processing' },
  [VideoPublicationStatus.PUBLISHED]: { label: '已发布', color: 'success' },
  [VideoPublicationStatus.FAILED]: { label: '发布失败', color: 'error' },
}

/** 发布中但队列里已没有任务时显示为“已中断”，提示可以重新发布 */
export function publicationStatusBadge(
  publication: Pick<VideoPublication, 'status' | 'interrupted'>,
): StatusBadge {
  if (publication.status === VideoPublicationStatus.PUBLISHING && publication.interrupted) {
    return { label: '已中断', color: 'warning' }
  }
  return PUBLICATION_STATUS_META[publication.status]
}

/** 成片列表中的发布状态：有在发布的显示“发布中”，否则按已发布的投放位置数，全部失败或中断时显示“发布失败” */
export function summarizeRenderPublications(
  publications: readonly Pick<VideoPublication, 'status' | 'interrupted' | 'running'>[],
): StatusBadge {
  if (publications.length === 0) return { label: '未发布', color: 'default' }
  if (publications.some(item => item.running)) return { label: '发布中', color: 'processing' }
  const published = publications.filter(item => item.status === VideoPublicationStatus.PUBLISHED)
  if (published.length > 0) return { label: `已发布 ${published.length} 处`, color: 'success' }
  return { label: '发布失败', color: 'error' }
}
export function canRetryPublication(
  publication: Pick<VideoPublication, 'status' | 'interrupted'>,
): boolean {
  return (
    publication.status === VideoPublicationStatus.FAILED ||
    (publication.status === VideoPublicationStatus.PUBLISHING && publication.interrupted)
  )
}

export function placementLabel(placement: PublishPlacement): string {
  const profile = findPublishPlacement(placement)
  const platform = profile ? findPublishPlatform(profile.platformId) : undefined
  if (!profile || !platform) return placement
  return `${platform.label} · ${placementShortLabel(platform.label, profile.label)}`
}

export function formatPercent(rate: number | null | undefined, digits = 1): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return EMPTY_VALUE
  return `${(rate * 100).toFixed(digits)}%`
}

export function shouldPollPublications(items: readonly VideoPublication[] | undefined): boolean {
  return Boolean(items?.some(item => item.running))
}

export interface PlacementChoice {
  value: PublishPlacement
  label: string
  /** 已发布或正在发布，不能再选 */
  disabled: boolean
  /** 该投放位置已有的发布记录 */
  existing: VideoPublication | undefined
}

export interface PlacementChoiceGroup {
  platform: string
  choices: PlacementChoice[]
}

/** 发布对话框中按平台分组的投放位置；失败或中断的记录可以再次选择（重新发布） */
export function buildPlacementChoices(
  existing: readonly VideoPublication[],
): PlacementChoiceGroup[] {
  return PUBLISH_PLATFORMS.map(platform => ({
    platform: platform.label,
    choices: PUBLISH_PLACEMENTS.filter(item => item.platformId === platform.id).map(item => {
      const record = existing.find(publication => publication.placement === item.id)
      return {
        value: item.id,
        label: placementShortLabel(platform.label, item.label),
        disabled: Boolean(record && !canRetryPublication(record)),
        existing: record,
      }
    }),
  }))
}

export interface PublishFormValues {
  placements: PublishPlacement[]
  caption: string
  hashtags: string[]
}

export type PublishRequestResult =
  { ok: true; value: CreateVideoPublicationsRequest } | { ok: false; error: string }

export function buildPublishRequest(
  renderId: string,
  values: PublishFormValues,
): PublishRequestResult {
  const parsed = CreateVideoPublicationsRequestSchema.safeParse({
    renderId,
    placements: values.placements,
    caption: values.caption,
    hashtags: values.hashtags,
  })
  if (parsed.success) return { ok: true, value: parsed.data }
  return { ok: false, error: parsed.error.issues[0]?.message ?? '发布内容不合法' }
}

export function describeCreateResult(result: CreateVideoPublicationsResult): string {
  const parts: string[] = []
  if (result.submitted.length > 0) parts.push(`已提交 ${result.submitted.length} 个投放位置`)
  if (result.existing.length > 0) {
    parts.push(`${result.existing.map(placementLabel).join('、')} 已发布或正在发布，未重复提交`)
  }
  return parts.join('；') || '没有需要发布的投放位置'
}

export const TREND_METRICS = ['views', 'interactions', 'likes', 'followersGained'] as const
export type TrendMetric = (typeof TREND_METRICS)[number]

export const TREND_METRIC_LABELS: Record<TrendMetric, string> = {
  views: '播放',
  interactions: '互动（赞 + 评 + 转 + 藏）',
  likes: '点赞',
  followersGained: '新增粉丝',
}

export function metricValue(metrics: VideoPublicationMetrics, metric: TrendMetric): number {
  if (metric === 'interactions') {
    return metrics.likes + metrics.comments + metrics.shares + metrics.saves
  }
  return metrics[metric]
}

export interface ChartBox {
  width: number
  height: number
  padding: number
}

export interface ChartPoint {
  x: number
  y: number
  value: number
  capturedAt: string
}

/** 横轴按同步时间等比例分布（只有一个点时居中），纵轴从 0 到最大值；最大值为 0 时画在底部 */
export function buildChartPoints(
  points: readonly VideoPublicationMetricPoint[],
  metric: TrendMetric,
  box: ChartBox,
): ChartPoint[] {
  if (points.length === 0) return []
  const times = points.map(point => new Date(point.capturedAt).getTime())
  const start = Math.min(...times)
  const span = Math.max(...times) - start
  const values = points.map(point => metricValue(point.metrics, metric))
  const max = Math.max(...values)
  const innerWidth = box.width - box.padding * 2
  const innerHeight = box.height - box.padding * 2
  return points.map((point, index) => {
    const time = times[index] ?? start
    const value = values[index] ?? 0
    return {
      x: box.padding + (span > 0 ? ((time - start) / span) * innerWidth : innerWidth / 2),
      y: box.padding + innerHeight - (max > 0 ? (value / max) * innerHeight : 0),
      value,
      capturedAt: point.capturedAt,
    }
  })
}

export function toSvgPath(points: readonly Pick<ChartPoint, 'x' | 'y'>[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ')
}
