/**
 * @file 情报常量
 * @description 热点资讯与爆款内容采集的关键词、Hashtag 与内容标签的数量和长度上限，行业采集配置的字段上限与定时设置（默认值、时刻格式、完整性校验），各社媒平台的链接域名、版位归属与版位中文名称，爆款内容检索策略的全集与中文说明，以及按链接识别版位、规范化 Hashtag 的纯函数；前后端共用。只用正则解析链接，不依赖 DOM 或 Node 的 URL。
 */
import {
  IntelScheduleFrequency,
  SocialPlacement,
  SocialPlatform,
  SocialSearchStrategy,
} from '../enums/intel.enum'

export const INTEL_MAX_KEYWORDS = 10
export const INTEL_MAX_KEYWORD_LENGTH = 50

/** 行业采集配置：名称长度与关键词、Hashtag 的数量上限 */
export const INTEL_TOPIC_MAX_NAME_LENGTH = 100
export const INTEL_TOPIC_MAX_KEYWORDS = 10
export const INTEL_TOPIC_MAX_HASHTAGS = 20

/** 行业采集配置每天最多的定时执行时刻数 */
export const INTEL_TOPIC_MAX_SCHEDULE_TIMES = 3
/** 新建配置默认的执行时刻 */
export const INTEL_TOPIC_DEFAULT_SCHEDULE_TIMES: readonly string[] = ['08:00']
/** 新建配置默认的每周执行日（ISO 星期，1 = 周一，7 = 周日） */
export const INTEL_TOPIC_DEFAULT_SCHEDULE_WEEKDAYS: readonly number[] = [1]
/** 执行时刻格式：24 小时制 HH:mm */
export const INTEL_SCHEDULE_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export interface IntelTopicScheduleFields {
  scheduleFrequency: IntelScheduleFrequency
  scheduleTimes: readonly string[]
  scheduleWeekdays: readonly number[]
  collectNews: boolean
  collectSocial: boolean
}

/** 定时设置是否完整；仅手动时不检查其余字段。返回中文错误，合法时返回 null */
export function topicScheduleError(fields: IntelTopicScheduleFields): string | null {
  if (fields.scheduleFrequency === IntelScheduleFrequency.MANUAL) return null
  if (fields.scheduleTimes.length === 0) return '请至少设置一个执行时间'
  if (
    fields.scheduleFrequency === IntelScheduleFrequency.WEEKLY &&
    fields.scheduleWeekdays.length === 0
  ) {
    return '每周执行时请至少选择一天'
  }
  if (!fields.collectNews && !fields.collectSocial) return '定时采集请至少选择一种采集内容'
  return null
}

/** 单个 Hashtag 的最大长度（含 #） */
export const INTEL_MAX_HASHTAG_LENGTH = 100

/** 每条爆款内容的中文内容标签数量与长度范围 */
export const SOCIAL_CONTENT_TAGS_MIN = 10
export const SOCIAL_CONTENT_TAGS_MAX = 20
export const SOCIAL_CONTENT_TAG_MAX_LENGTH = 20

/** 每条爆款内容保留的原帖 Hashtag 数量上限 */
export const SOCIAL_MAX_HASHTAGS = 30

/** 开场钩子摘要的最大长度 */
export const SOCIAL_HOOK_MAX_LENGTH = 300

/** 每条热门视频保留的评论样本数 */
export const SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS = 5

/** 各平台视频与账号链接允许的域名（含子域名），用于拒绝编造或跨平台的链接 */
const SOCIAL_PLATFORM_HOSTS: Record<SocialPlatform, readonly string[]> = {
  [SocialPlatform.TIKTOK]: ['tiktok.com'],
  [SocialPlatform.YOUTUBE]: ['youtube.com', 'youtu.be'],
  [SocialPlatform.FACEBOOK]: ['facebook.com', 'fb.watch', 'fb.com'],
  [SocialPlatform.INSTAGRAM]: ['instagram.com'],
}

/** 版位所属的平台 */
export const SOCIAL_PLACEMENT_PLATFORM: Record<SocialPlacement, SocialPlatform> = {
  [SocialPlacement.YOUTUBE_SHORTS]: SocialPlatform.YOUTUBE,
  [SocialPlacement.YOUTUBE_VIDEO]: SocialPlatform.YOUTUBE,
  [SocialPlacement.TIKTOK_FEED]: SocialPlatform.TIKTOK,
  [SocialPlacement.INSTAGRAM_REELS]: SocialPlatform.INSTAGRAM,
  [SocialPlacement.INSTAGRAM_POST]: SocialPlatform.INSTAGRAM,
  [SocialPlacement.FACEBOOK_REELS]: SocialPlatform.FACEBOOK,
  [SocialPlacement.FACEBOOK_VIDEO]: SocialPlatform.FACEBOOK,
}

/** 版位的中文展示名称 */
export const SOCIAL_PLACEMENT_LABELS: Record<SocialPlacement, string> = {
  [SocialPlacement.YOUTUBE_SHORTS]: 'YouTube Shorts',
  [SocialPlacement.YOUTUBE_VIDEO]: 'YouTube 视频',
  [SocialPlacement.TIKTOK_FEED]: 'TikTok 信息流',
  [SocialPlacement.INSTAGRAM_REELS]: 'Instagram Reels',
  [SocialPlacement.INSTAGRAM_POST]: 'Instagram 图文帖',
  [SocialPlacement.FACEBOOK_REELS]: 'Facebook Reels',
  [SocialPlacement.FACEBOOK_VIDEO]: 'Facebook 视频',
}

/** 全部爆款内容检索策略，顺序固定；新建配置与未指定策略时默认全部启用 */
export const ALL_SOCIAL_SEARCH_STRATEGIES: readonly SocialSearchStrategy[] =
  Object.values(SocialSearchStrategy)

/** 爆款内容检索策略的中文名称与说明 */
export const SOCIAL_SEARCH_STRATEGY_META: Record<
  SocialSearchStrategy,
  { label: string; description: string }
> = {
  [SocialSearchStrategy.EXCLUDE_SEEN]: {
    label: '排除已采内容',
    description: '把近期已采集过的链接告诉 Agent，不再重复返回',
  },
  [SocialSearchStrategy.ROTATE_ANGLES]: {
    label: '轮换搜索角度',
    description: '每个批次换一组搜索角度与关键词顺序，减少每次搜到同一批内容',
  },
  [SocialSearchStrategy.PROFILE_TERMS]: {
    label: '画像扩充搜索词',
    description: '用企业画像中的产品、应用场景、关键词与 Hashtag 补充搜索词',
  },
}
/** 全部版位，顺序与枚举定义一致 */
export const ALL_SOCIAL_PLACEMENTS: readonly SocialPlacement[] = Object.values(SocialPlacement)

/** 某个平台下的全部版位 */
export function placementsOfPlatform(platform: SocialPlatform): SocialPlacement[] {
  return ALL_SOCIAL_PLACEMENTS.filter(
    placement => SOCIAL_PLACEMENT_PLATFORM[placement] === platform,
  )
}

// 带用户信息（user@host）的链接直接视为不匹配
const HTTP_URL_PATTERN = /^https?:\/\/([^/?#:@\s]+)(?::\d+)?([/?#][\s\S]*)?$/i

interface ParsedHttpUrl {
  host: string
  path: string
  query: string
}

function parseHttpUrl(url: string): ParsedHttpUrl | null {
  const match = HTTP_URL_PATTERN.exec(url.trim())
  const host = match?.[1]?.toLowerCase()
  if (!host) return null
  const rest = (match?.[2] ?? '').replace(/#[\s\S]*$/, '')
  const queryIndex = rest.indexOf('?')
  return queryIndex === -1
    ? { host, path: rest, query: '' }
    : { host, path: rest.slice(0, queryIndex), query: rest.slice(queryIndex + 1) }
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`)
}

/** 链接是否为该平台的 http(s) 链接 */
export function isSocialPlatformUrl(platform: SocialPlatform, url: string): boolean {
  const parsed = parseHttpUrl(url)
  if (!parsed) return false
  return SOCIAL_PLATFORM_HOSTS[platform].some(domain => hostMatches(parsed.host, domain))
}

const ID = '[A-Za-z0-9_-]+'
const YOUTUBE_SHORTS_PATH = new RegExp(`^/shorts/${ID}/?$`)
const YOUTUBE_WATCH_PATH = /^\/watch\/?$/
const YOUTUBE_LIVE_PATH = new RegExp(`^/live/${ID}/?$`)
const YOUTU_BE_PATH = new RegExp(`^/${ID}/?$`)
const TIKTOK_VIDEO_PATH = /^\/(?:@|%40)[^/]+\/video\/\d+\/?$/i
const INSTAGRAM_REEL_PATH = new RegExp(`^(?:/[^/]+)?/reels?/${ID}/?$`)
const INSTAGRAM_POST_PATH = new RegExp(`^(?:/[^/]+)?/p/${ID}/?$`)
const FACEBOOK_REEL_PATH = new RegExp(`^/reel/${ID}/?$`)
const FACEBOOK_VIDEO_PATHS = [/^\/[^/]+\/videos\/[^/]+/, /^\/videos\/[^/]+/]
const FACEBOOK_WATCH_PATH = /^\/watch\/?$/
const FB_WATCH_PATH = new RegExp(`^/${ID}/?$`)
const VIDEO_ID_QUERY = /(?:^|&)v=[^&]+/

function detectYoutube({ path, query }: ParsedHttpUrl): SocialPlacement | null {
  if (YOUTUBE_SHORTS_PATH.test(path)) return SocialPlacement.YOUTUBE_SHORTS
  if (YOUTUBE_WATCH_PATH.test(path) && VIDEO_ID_QUERY.test(query)) {
    return SocialPlacement.YOUTUBE_VIDEO
  }
  if (YOUTUBE_LIVE_PATH.test(path)) return SocialPlacement.YOUTUBE_VIDEO
  return null
}

function detectFacebook({ path, query }: ParsedHttpUrl): SocialPlacement | null {
  if (FACEBOOK_REEL_PATH.test(path)) return SocialPlacement.FACEBOOK_REELS
  if (FACEBOOK_VIDEO_PATHS.some(pattern => pattern.test(path))) {
    return SocialPlacement.FACEBOOK_VIDEO
  }
  if (FACEBOOK_WATCH_PATH.test(path) && VIDEO_ID_QUERY.test(query)) {
    return SocialPlacement.FACEBOOK_VIDEO
  }
  return null
}

/**
 * 按链接识别爆款内容所属的版位；账号主页、搜索页、话题页等非单条内容的链接返回 null。
 * 域名必须属于对应平台（允许 www.、m. 等子域名）。
 */
export function detectSocialPlacement(url: string): SocialPlacement | null {
  const parsed = parseHttpUrl(url)
  if (!parsed) return null
  const { host, path } = parsed
  if (hostMatches(host, 'youtu.be')) {
    return YOUTU_BE_PATH.test(path) ? SocialPlacement.YOUTUBE_VIDEO : null
  }
  if (hostMatches(host, 'youtube.com')) return detectYoutube(parsed)
  if (hostMatches(host, 'tiktok.com')) {
    return TIKTOK_VIDEO_PATH.test(path) ? SocialPlacement.TIKTOK_FEED : null
  }
  if (hostMatches(host, 'instagram.com')) {
    if (INSTAGRAM_REEL_PATH.test(path)) return SocialPlacement.INSTAGRAM_REELS
    if (INSTAGRAM_POST_PATH.test(path)) return SocialPlacement.INSTAGRAM_POST
    return null
  }
  if (hostMatches(host, 'fb.watch')) {
    return FB_WATCH_PATH.test(path) ? SocialPlacement.FACEBOOK_VIDEO : null
  }
  if (hostMatches(host, 'facebook.com') || hostMatches(host, 'fb.com')) {
    return detectFacebook(parsed)
  }
  return null
}

/** 链接是否为该版位的单条内容链接 */
export function isSocialPlacementUrl(placement: SocialPlacement, url: string): boolean {
  return detectSocialPlacement(url) === placement
}

/**
 * 规范化 Hashtag：去掉首尾空白与开头的 #（含全角＃），返回 `#` + 正文，保留原语言与大小写；
 * 正文为空、含空白或含 # 时返回 null。
 */
export function normalizeHashtag(raw: string): string | null {
  const body = raw.trim().replace(/^[#＃\s]+/, '')
  if (body.length === 0 || /[\s#＃]/.test(body)) return null
  return `#${body}`
}
