/**
 * @file 情报枚举
 * @description 定义情报资料的来源类型、采集方式、采集批次的类型 / 触发方式 / 状态，以及爆款内容与用户画像所用的社媒平台、平台版位、画像状态与置信度、爆款规律总结状态、爆款内容数据来源与排序方式，爆款内容检索策略，以及行业采集配置的定时频率。
 */

/** 情报来源类型；新的采集只采行业动态，竞品与参考保留用于展示历史资料 */
export const IntelSourceType = {
  /** 行业动态 */
  INDUSTRY: 'industry',
  /** 竞品内容 */
  COMPETITOR: 'competitor',
  /** 参考素材 */
  REFERENCE: 'reference',
} as const
export type IntelSourceType = (typeof IntelSourceType)[keyof typeof IntelSourceType]

/** 采集方式 */
export const IntelCollector = {
  /** Mastra Agent（agy / codex）自行搜索并抓取网页 */
  AGENT: 'agent',
  /** crawler 接口（如 Firecrawl） */
  CRAWLER: 'crawler',
} as const
export type IntelCollector = (typeof IntelCollector)[keyof typeof IntelCollector]

/** 采集批次状态：collecting → reviewing（bot 校验）→ completed，采集失败为 failed */
export const IntelCollectionStatus = {
  COLLECTING: 'collecting',
  REVIEWING: 'reviewing',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type IntelCollectionStatus =
  (typeof IntelCollectionStatus)[keyof typeof IntelCollectionStatus]

/** 采集批次类型 */
export const IntelCollectionKind = {
  /** 热点资讯：按关键词采集行业动态 */
  NEWS: 'news',
  /** 爆款内容：按行业关键词/Hashtag 与版位采集各社媒平台的爆款内容 */
  SOCIAL: 'social',
} as const
export type IntelCollectionKind = (typeof IntelCollectionKind)[keyof typeof IntelCollectionKind]

/** 采集批次的触发方式 */
export const IntelTrigger = {
  MANUAL: 'manual',
  /** 按行业采集配置的定时设置触发 */
  SCHEDULE: 'schedule',
} as const
export type IntelTrigger = (typeof IntelTrigger)[keyof typeof IntelTrigger]

/** 爆款内容与用户画像覆盖的社媒平台 */
export const SocialPlatform = {
  TIKTOK: 'tiktok',
  YOUTUBE: 'youtube',
  FACEBOOK: 'facebook',
  INSTAGRAM: 'instagram',
} as const
export type SocialPlatform = (typeof SocialPlatform)[keyof typeof SocialPlatform]

/** 爆款内容采集与用户画像所用的平台版位，每个版位只属于一个社媒平台 */
export const SocialPlacement = {
  /** YouTube Shorts 竖屏短视频，链接形如 `/shorts/<id>` */
  YOUTUBE_SHORTS: 'youtube-shorts',
  /** YouTube 横屏中长视频，链接形如 `/watch?v=<id>`、`youtu.be/<id>` */
  YOUTUBE_VIDEO: 'youtube-video',
  /** TikTok 信息流视频，链接形如 `/@<账号>/video/<id>` */
  TIKTOK_FEED: 'tiktok-feed',
  /** Instagram Reels 短视频，链接形如 `/reel/<code>` */
  INSTAGRAM_REELS: 'instagram-reels',
  /** Instagram 图文 / 轮播帖，链接形如 `/p/<code>` */
  INSTAGRAM_POST: 'instagram-post',
  /** Facebook Reels 短视频，链接形如 `/reel/<id>` */
  FACEBOOK_REELS: 'facebook-reels',
  /** Facebook 常规视频，链接形如 `/videos/<id>`、`/watch/?v=<id>`、`fb.watch/<code>` */
  FACEBOOK_VIDEO: 'facebook-video',
} as const
export type SocialPlacement = (typeof SocialPlacement)[keyof typeof SocialPlacement]

/** 用户画像状态：generating（Agent 推断中）→ completed，失败为 failed，可重新生成新版本 */
export const AudiencePersonaStatus = {
  GENERATING: 'generating',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type AudiencePersonaStatus =
  (typeof AudiencePersonaStatus)[keyof typeof AudiencePersonaStatus]

/** 爆款内容批次的爆款规律总结状态：none（没有可总结的内容或尚未提交）→ generating → completed，失败为 failed，可重新生成 */
export const TrendSummaryStatus = {
  NONE: 'none',
  GENERATING: 'generating',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type TrendSummaryStatus = (typeof TrendSummaryStatus)[keyof typeof TrendSummaryStatus]

/** 画像推断的置信度：证据越少、越间接，置信度越低 */
export const PersonaConfidence = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
} as const
export type PersonaConfidence = (typeof PersonaConfidence)[keyof typeof PersonaConfidence]

/** 热门视频数据的来源：Agent 的网页工具打不开多数社媒页面，只能依据搜索结果中的页面摘录 */
export const SocialVideoSource = {
  /** Agent 打开了视频页面核对 */
  PAGE: 'page',
  /** 来自搜索结果中该视频页面的摘录，未打开页面核对 */
  SEARCH: 'search',
} as const
export type SocialVideoSource = (typeof SocialVideoSource)[keyof typeof SocialVideoSource]

/** 热门视频列表排序 */
export const SocialVideoSort = {
  /** 按发布时间（未知时按最近采集时间）倒序 */
  RECENT: 'recent',
  /** 按播放量倒序，没有播放量的排在最后 */
  VIEWS: 'views',
} as const
export type SocialVideoSort = (typeof SocialVideoSort)[keyof typeof SocialVideoSort]

/** 爆款内容检索策略：减少与以往批次重复、扩大召回；行业采集配置给出默认值，单次采集可以改选 */
export const SocialSearchStrategy = {
  /** 把近期已采集过的内容链接告诉 Agent，要求不再返回 */
  EXCLUDE_SEEN: 'exclude-seen',
  /** 按批次 id 确定性轮换搜索角度与关键词顺序，不同批次从不同角度搜索 */
  ROTATE_ANGLES: 'rotate-angles',
  /** 用企业画像的产品、应用场景、关键词与 Hashtag 扩充搜索词 */
  PROFILE_TERMS: 'profile-terms',
} as const
export type SocialSearchStrategy = (typeof SocialSearchStrategy)[keyof typeof SocialSearchStrategy]

/** 行业采集配置的定时频率；时区统一使用 INTEL_SCHEDULE_TZ */
export const IntelScheduleFrequency = {
  /** 每天 */
  DAILY: 'daily',
  /** 周一至周五 */
  WEEKDAYS: 'weekdays',
  /** 每周指定的几天 */
  WEEKLY: 'weekly',
  /** 不定时，只手动采集 */
  MANUAL: 'manual',
} as const
export type IntelScheduleFrequency =
  (typeof IntelScheduleFrequency)[keyof typeof IntelScheduleFrequency]
