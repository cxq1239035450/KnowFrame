/**
 * @file 爆款内容筛选与展示工具
 * @description 爆款内容列表的筛选条件（默认值、时间范围近 7 天 / 近 30 天 / 全部与 since 参数换算、切换平台时清除不属于该平台的版位、转换为查询参数）、互动数据的展示顺序与名称、相对发布时间（如“3 天前”）、时长（mm:ss）与内容标签的折叠展示；纯函数。
 */
import {
  type OutputLanguage,
  type PublishMarket,
  SOCIAL_PLACEMENT_PLATFORM,
  type SocialPlacement,
  type SocialPlatform,
  type SocialVideoListQuery,
  type SocialVideoMetrics,
  SocialVideoSort,
} from '@knowframe/shared'
import { EMPTY_VALUE } from '@/lib/format'

export const VIDEO_TIME_RANGES = ['7d', '30d', 'all'] as const
export type VideoTimeRange = (typeof VIDEO_TIME_RANGES)[number]

const RANGE_DAYS: Record<Exclude<VideoTimeRange, 'all'>, number> = { '7d': 7, '30d': 30 }

export const VIDEO_TIME_RANGE_OPTIONS: { value: VideoTimeRange; label: string }[] = [
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
  { value: 'all', label: '全部' },
]

const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

/**
 * 时间范围换算为 since（ISO 8601）；“全部”不限制。
 * 向下取整到整点，使同一小时内的查询参数保持不变，不会因毫秒变化反复请求。
 */
export function computeSince(range: VideoTimeRange, now: number = Date.now()): string | undefined {
  if (range === 'all') return undefined
  const start = now - RANGE_DAYS[range] * DAY_MS
  return new Date(Math.floor(start / HOUR_MS) * HOUR_MS).toISOString()
}

export const METRIC_FIELDS: { key: keyof SocialVideoMetrics; label: string }[] = [
  { key: 'views', label: '播放' },
  { key: 'likes', label: '点赞' },
  { key: 'comments', label: '评论' },
  { key: 'shares', label: '分享' },
]

export interface VideoFilters {
  placement?: SocialPlacement
  platform?: SocialPlatform
  topicId?: string
  /** 匹配内容标签或原帖 Hashtag，提交前去掉首尾空白 */
  tag?: string
  market?: PublishMarket
  language?: OutputLanguage
  range: VideoTimeRange
  /** 由 range 换算得到，在切换时间范围时计算，避免每次渲染变化 */
  since?: string
  sort: SocialVideoSort
}

export function createVideoFilters(): VideoFilters {
  const range: VideoTimeRange = 'all'
  return { range, since: computeSince(range), sort: SocialVideoSort.RECENT }
}

/** 切换平台：已选版位不属于新平台时清除 */
export function applyPlatformFilter(
  filters: VideoFilters,
  platform: SocialPlatform | undefined,
): VideoFilters {
  const keepPlacement =
    filters.placement !== undefined &&
    (platform === undefined || SOCIAL_PLACEMENT_PLATFORM[filters.placement] === platform)
  return { ...filters, platform, placement: keepPlacement ? filters.placement : undefined }
}

export type VideoFilterQuery = Omit<Partial<SocialVideoListQuery>, 'page' | 'pageSize'>

/** 列表查询参数：去掉只用于界面的时间范围与空的标签 */
export function toVideoQuery(filters: VideoFilters): VideoFilterQuery {
  const { range: _range, tag, ...query } = filters
  const trimmed = tag?.trim()
  return trimmed ? { ...query, tag: trimmed } : query
}

/** 相对时间，如“3 天前”；拿不到发布时间时显示“未知” */
export function formatRelativeTime(iso: string | null, now: number = Date.now()): string {
  if (!iso) return '未知'
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return '未知'
  const diff = now - time
  if (diff < MINUTE_MS) return '刚刚'
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)} 分钟前`
  if (diff < DAY_MS) return `${Math.floor(diff / HOUR_MS)} 小时前`
  const days = Math.floor(diff / DAY_MS)
  if (days < 30) return `${days} 天前`
  if (days < 365) return `${Math.floor(days / 30)} 个月前`
  return `${Math.floor(days / 365)} 年前`
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** 时长显示为 mm:ss，超过一小时为 h:mm:ss；图文帖或拿不到时显示占位符 */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return EMPTY_VALUE
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`
}

/** 列表中只展示前几个内容标签，其余折叠为“+N” */
export function splitTags(
  tags: readonly string[],
  max = 5,
): { visible: string[]; hiddenCount: number } {
  return { visible: tags.slice(0, max), hiddenCount: Math.max(tags.length - max, 0) }
}
