/**
 * @file 爆款内容结果规范化
 * @description 纯函数：逐条校验 Agent 返回的爆款内容——版位以链接形态识别为准（Agent 标注的版位与链接不一致但链接属于本次要求的另一版位时按链接纠正；搜索结果常把 Shorts 显示为 watch / youtu.be 链接，因此 Agent 标注为 YouTube Shorts、本次要求 Shorts 且未要求 YouTube 视频时，把这类链接改写为同一视频的 Shorts 链接），链接不是本次要求版位的单条内容（含编造或跨平台的链接）、标题为空、中文内容标签去重后不足下限的条目丢弃；账号链接不属于该平台时置空；互动数据只接受非负整数（或纯数字字符串），否则为 null，绝不估算；时长只接受非负整数秒，图文帖一律为 null；Hashtag 规范化为 #正文并去重；评论样本去空并截断；数据依据只认可明确的 page，其余视为搜索摘录；发布时间统一为 ISO 8601；按平台 + 归一化链接去重并截断到条数上限。原始结果不是列表，或有条目但全部不合格时抛出 SocialVideosError。
 */
import { z } from 'zod'
import {
  detectSocialPlacement,
  INTEL_MAX_HASHTAG_LENGTH,
  isSocialPlatformUrl,
  normalizeHashtag,
  SOCIAL_CONTENT_TAG_MAX_LENGTH,
  SOCIAL_CONTENT_TAGS_MAX,
  SOCIAL_CONTENT_TAGS_MIN,
  SOCIAL_HOOK_MAX_LENGTH,
  SOCIAL_MAX_HASHTAGS,
  SOCIAL_PLACEMENT_PLATFORM,
  SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS,
  SocialPlacement,
  type SocialPlatform,
  SocialVideoSource,
} from '@knowframe/shared'
import { normalizeSocialUrl, socialUrlKey, toYoutubeShortsUrl } from './social-url'

export class SocialVideosError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SocialVideosError'
  }
}

export const SOCIAL_TITLE_MAX_CHARS = 500
export const SOCIAL_DESCRIPTION_MAX_CHARS = 2000
export const SOCIAL_ACCOUNT_NAME_MAX_CHARS = 200
export const SOCIAL_COMMENT_MAX_CHARS = 300
export const SOCIAL_REASON_MAX_CHARS = 1000

export interface NormalizedSocialVideo {
  placement: SocialPlacement
  platform: SocialPlatform
  url: string
  urlKey: string
  accountName: string
  accountUrl: string | null
  title: string
  description: string
  publishedAt: string | null
  durationSec: number | null
  hookSummary: string
  hashtags: string[]
  contentTags: string[]
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  sampleComments: string[]
  popularityReason: string
  dataSource: SocialVideoSource
}

export interface NormalizeSocialVideosOptions {
  placements: readonly SocialPlacement[]
  maxVideos: number
}

export interface NormalizeSocialVideosResult {
  videos: NormalizedSocialVideo[]
  /** Agent 返回的条目数 */
  received: number
  /** 被丢弃条目的原因 */
  problems: string[]
}

const RawResultSchema = z.object({ videos: z.array(z.unknown()) })

const RawVideoSchema = z.object({
  placement: z.unknown(),
  url: z.string(),
  accountName: z.unknown(),
  accountUrl: z.unknown(),
  title: z.unknown(),
  description: z.unknown(),
  publishedAt: z.unknown(),
  durationSec: z.unknown(),
  hookSummary: z.unknown(),
  hashtags: z.unknown(),
  contentTags: z.unknown(),
  views: z.unknown(),
  likes: z.unknown(),
  comments: z.unknown(),
  shares: z.unknown(),
  sampleComments: z.unknown(),
  popularityReason: z.unknown(),
  dataSource: z.unknown().optional(),
})

const DIGITS = /^\d{1,3}(?:,\d{3})+$|^\d+$/

export function clipText(value: unknown, maxChars: number): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, maxChars)
}

/** 只接受非负安全整数；字符串只接受纯数字（可带千分位逗号），1.2M 这类需要换算的视为未提供 */
export function toMetric(value: unknown): number | null {
  let number: number
  if (typeof value === 'number') number = value
  else if (typeof value === 'string' && DIGITS.test(value.trim()))
    number = Number(value.trim().replaceAll(',', ''))
  else return null
  return Number.isSafeInteger(number) && number >= 0 ? number : null
}

export function toIsoDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}

function toComments(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map(comment => clipText(comment, SOCIAL_COMMENT_MAX_CHARS))
    .filter(Boolean)
    .slice(0, SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS)
}

/** 去空白、截断、去重；不足下限时由调用方丢弃整条内容，不补造标签 */
export function toContentTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const tags = value
    .map(tag => clipText(tag, SOCIAL_CONTENT_TAG_MAX_LENGTH).replace(/^[#＃]+/, ''))
    .filter(Boolean)
  return [...new Set(tags)].slice(0, SOCIAL_CONTENT_TAGS_MAX)
}

export function toHashtags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of value) {
    if (typeof raw !== 'string') continue
    const tag = normalizeHashtag(raw)
    if (!tag || tag.length > INTEL_MAX_HASHTAG_LENGTH || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    result.push(tag)
  }
  return result.slice(0, SOCIAL_MAX_HASHTAGS)
}

function toDuration(placement: SocialPlacement, value: unknown): number | null {
  if (placement === SocialPlacement.INSTAGRAM_POST) return null
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function toAccountUrl(platform: SocialPlatform, value: unknown): string | null {
  if (typeof value !== 'string' || !isSocialPlatformUrl(platform, value)) return null
  return normalizeSocialUrl(value)
}

type ItemOutcome = { video: NormalizedSocialVideo } | { problem: string }

function resolvePlacementUrl(
  labeled: unknown,
  url: string,
  placements: ReadonlySet<SocialPlacement>,
): { placement: SocialPlacement; url: string } | null {
  const detected = detectSocialPlacement(url)
  if (
    detected === SocialPlacement.YOUTUBE_VIDEO &&
    labeled === SocialPlacement.YOUTUBE_SHORTS &&
    placements.has(SocialPlacement.YOUTUBE_SHORTS) &&
    !placements.has(SocialPlacement.YOUTUBE_VIDEO)
  ) {
    const shortsUrl = toYoutubeShortsUrl(url)
    if (shortsUrl) return { placement: SocialPlacement.YOUTUBE_SHORTS, url: shortsUrl }
  }
  return detected && placements.has(detected) ? { placement: detected, url } : null
}

function normalizeItem(item: unknown, placements: ReadonlySet<SocialPlacement>): ItemOutcome {
  const parsed = RawVideoSchema.safeParse(item)
  if (!parsed.success) return { problem: `字段缺失或类型不对：${z.prettifyError(parsed.error)}` }
  const raw = parsed.data
  const resolved = resolvePlacementUrl(raw.placement, raw.url, placements)
  if (!resolved) {
    return {
      problem: `链接不是要求版位的单条内容（标注为 ${String(raw.placement)}）：${raw.url.slice(0, 200)}`,
    }
  }
  const { placement } = resolved
  const platform = SOCIAL_PLACEMENT_PLATFORM[placement]
  const url = normalizeSocialUrl(resolved.url)
  if (!url) return { problem: `链接无效：${raw.url.slice(0, 200)}` }
  const title = clipText(raw.title, SOCIAL_TITLE_MAX_CHARS)
  if (!title) return { problem: `标题为空：${url}` }
  const contentTags = toContentTags(raw.contentTags)
  if (contentTags.length < SOCIAL_CONTENT_TAGS_MIN) {
    return { problem: `内容标签不足 ${SOCIAL_CONTENT_TAGS_MIN} 个：${url}` }
  }
  return {
    video: {
      placement,
      platform,
      url,
      urlKey: socialUrlKey(platform, url),
      accountName: clipText(raw.accountName, SOCIAL_ACCOUNT_NAME_MAX_CHARS),
      accountUrl: toAccountUrl(platform, raw.accountUrl),
      title,
      description: clipText(raw.description, SOCIAL_DESCRIPTION_MAX_CHARS),
      publishedAt: toIsoDate(raw.publishedAt),
      durationSec: toDuration(placement, raw.durationSec),
      hookSummary: clipText(raw.hookSummary, SOCIAL_HOOK_MAX_LENGTH),
      hashtags: toHashtags(raw.hashtags),
      contentTags,
      views: toMetric(raw.views),
      likes: toMetric(raw.likes),
      comments: toMetric(raw.comments),
      shares: toMetric(raw.shares),
      sampleComments: toComments(raw.sampleComments),
      popularityReason: clipText(raw.popularityReason, SOCIAL_REASON_MAX_CHARS),
      // 未说明或取值不对时按未核对处理，不把搜索摘录当成核对过的页面
      dataSource:
        raw.dataSource === SocialVideoSource.PAGE
          ? SocialVideoSource.PAGE
          : SocialVideoSource.SEARCH,
    },
  }
}

export function normalizeSocialVideos(
  raw: unknown,
  options: NormalizeSocialVideosOptions,
): NormalizeSocialVideosResult {
  const parsed = RawResultSchema.safeParse(raw)
  if (!parsed.success) throw new SocialVideosError('Agent 返回的不是爆款内容列表')
  const placements = new Set(options.placements)
  const seen = new Set<string>()
  const videos: NormalizedSocialVideo[] = []
  const problems: string[] = []
  parsed.data.videos.forEach((item, index) => {
    const outcome = normalizeItem(item, placements)
    if ('problem' in outcome) {
      problems.push(`第 ${index + 1} 条：${outcome.problem}`)
      return
    }
    if (seen.has(outcome.video.urlKey)) return
    seen.add(outcome.video.urlKey)
    videos.push(outcome.video)
  })
  const received = parsed.data.videos.length
  if (received > 0 && videos.length === 0) {
    throw new SocialVideosError(
      `Agent 返回的爆款内容全部不合格：${problems.join('；').slice(0, 500)}`,
    )
  }
  return { videos: videos.slice(0, options.maxVideos), received, problems }
}
