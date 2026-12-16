/**
 * @file 行业采集配置、爆款内容与用户画像 schema
 * @description 定义行业采集配置（关键词、Hashtag、版位、市场与语言、爆款内容自动拆解的补充维度、爆款内容检索策略、定时频率 / 执行时刻 / 采集内容）、按版位采集的爆款内容（链接、账号、发布时间、时长、开场钩子、原帖 Hashtag、中文内容标签、可选的播放与互动数据、评论样本、数据来源）、Agent 推断的分版位用户画像（按行业配置 × 版位 × 市场 × 语言分版本）、采集批次的爆款规律总结、手动发起爆款内容采集与重新生成画像的请求，以及定时采集的状态。互动数据拿不到时为 null，不允许编造。本文件不得 import intel.schema，避免循环依赖。
 */
import { z } from 'zod'
import {
  ALL_SOCIAL_PLACEMENTS,
  ALL_SOCIAL_SEARCH_STRATEGIES,
  INTEL_MAX_HASHTAG_LENGTH,
  INTEL_MAX_KEYWORD_LENGTH,
  INTEL_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_HASHTAGS,
  INTEL_TOPIC_MAX_KEYWORDS,
  INTEL_SCHEDULE_TIME_PATTERN,
  INTEL_TOPIC_DEFAULT_SCHEDULE_TIMES,
  INTEL_TOPIC_DEFAULT_SCHEDULE_WEEKDAYS,
  INTEL_TOPIC_MAX_NAME_LENGTH,
  INTEL_TOPIC_MAX_SCHEDULE_TIMES,
  normalizeHashtag,
  topicScheduleError,
  SOCIAL_CONTENT_TAG_MAX_LENGTH,
  SOCIAL_CONTENT_TAGS_MAX,
  SOCIAL_CONTENT_TAGS_MIN,
  SOCIAL_HOOK_MAX_LENGTH,
  SOCIAL_MAX_HASHTAGS,
  SOCIAL_PLACEMENT_PLATFORM,
  SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS,
} from '../constants/intel.constants'
import {
  AudiencePersonaStatus,
  IntelScheduleFrequency,
  PersonaConfidence,
  SocialPlacement,
  SocialPlatform,
  SocialSearchStrategy,
  SocialVideoSort,
  SocialVideoSource,
} from '../enums/intel.enum'
import { ALL_VIDEO_ANALYSIS_ASPECTS } from '../constants/video-analysis.constants'
import { VideoAnalysisAspect } from '../enums/video-analysis.enum'
import { OutputLanguage, PublishMarket } from '../enums/video-studio.enum'
import { PaginationQuerySchema } from './common.schema'
import { videoAnalysisAspectList } from './video-analysis.schema'

const NEED_KEYWORD_OR_HASHTAG = '至少填写一个关键词或 Hashtag'

const keywordList = (max: number) =>
  z
    .array(z.string().trim().min(1).max(INTEL_MAX_KEYWORD_LENGTH))
    .max(max)
    .transform(values => [...new Set(values)])

/** Hashtag 列表：逐个规范化为 `#正文`，忽略大小写去重后再检查数量上限 */
export const hashtagList = (max: number) =>
  z.array(z.string()).transform((values, ctx) => {
    const seen = new Set<string>()
    const result: string[] = []
    values.forEach((raw, index) => {
      const tag = normalizeHashtag(raw)
      if (tag === null || tag.length > INTEL_MAX_HASHTAG_LENGTH) {
        ctx.addIssue({ code: 'custom', message: `无效的 Hashtag：${raw}`, path: [index] })
        return
      }
      const key = tag.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      result.push(tag)
    })
    if (result.length > max) {
      ctx.addIssue({ code: 'custom', message: `Hashtag 最多 ${max} 个` })
    }
    return result
  })

const placementList = () =>
  z
    .array(z.enum(SocialPlacement))
    .min(1)
    .transform(values => [...new Set(values)])

/** 爆款内容检索策略列表：去重并按固定顺序排列，可以为空（全部关闭） */
export const socialSearchStrategyList = () =>
  z
    .array(z.enum(SocialSearchStrategy))
    .transform(values => ALL_SOCIAL_SEARCH_STRATEGIES.filter(item => values.includes(item)))

/** 执行时刻：HH:mm，去重后按时间先后排列 */
const scheduleTimeList = () =>
  z
    .array(z.string().regex(INTEL_SCHEDULE_TIME_PATTERN, '执行时间格式应为 HH:mm'))
    .transform(values => [...new Set(values)].sort())
    .refine(values => values.length <= INTEL_TOPIC_MAX_SCHEDULE_TIMES, {
      message: `执行时间最多 ${INTEL_TOPIC_MAX_SCHEDULE_TIMES} 个`,
    })

/** 每周执行日：ISO 星期 1–7，去重后升序 */
const scheduleWeekdayList = () =>
  z
    .array(z.number().int().min(1).max(7))
    .transform(values => [...new Set(values)].sort((a, b) => a - b))

const marketField = () => z.enum(PublishMarket).default(PublishMarket.GLOBAL)
const languageField = () => z.enum(OutputLanguage).nullable().default(null)

/** 行业采集配置：一个垂直行业的关键词、Hashtag 与要采集的版位，定时采集按启用中的配置执行；已删除的配置不再返回 */
export const IntelTopicSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** 热点资讯与爆款内容的检索关键词 */
  keywords: z.array(z.string()),
  /** 规范化后的 Hashtag，形如 #skincare */
  hashtags: z.array(z.string()),
  placements: z.array(z.enum(SocialPlacement)),
  market: z.enum(PublishMarket),
  /** 内容语言，null 表示不限 */
  language: z.enum(OutputLanguage).nullable(),
  /** 停用的配置不参与定时采集 */
  enabled: z.boolean(),
  /** 爆款内容自动拆解时分析的补充维度（剧本、运镜、产品总是分析） */
  analysisAspects: z.array(z.enum(VideoAnalysisAspect)),
  /** 爆款内容采集默认使用的检索策略 */
  searchStrategies: z.array(z.enum(SocialSearchStrategy)),
  /** 定时频率；仅手动时不参与定时采集 */
  scheduleFrequency: z.enum(IntelScheduleFrequency),
  /** 每天的执行时刻（HH:mm，按 INTEL_SCHEDULE_TZ） */
  scheduleTimes: z.array(z.string()),
  /** 每周执行日（ISO 星期，1 = 周一），只在每周频率下使用 */
  scheduleWeekdays: z.array(z.number().int()),
  /** 定时采集是否采热点资讯 */
  collectNews: z.boolean(),
  /** 定时采集是否采爆款内容 */
  collectSocial: z.boolean(),
  /** 下一次定时执行时间；定时总开关关闭、配置停用或仅手动时为 null */
  nextScheduledAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type IntelTopic = z.infer<typeof IntelTopicSchema>

export const CreateIntelTopicRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(INTEL_TOPIC_MAX_NAME_LENGTH),
    keywords: keywordList(INTEL_TOPIC_MAX_KEYWORDS).default([]),
    hashtags: hashtagList(INTEL_TOPIC_MAX_HASHTAGS).default([]),
    placements: placementList().default([...ALL_SOCIAL_PLACEMENTS]),
    market: marketField(),
    language: languageField(),
    enabled: z.boolean().default(true),
    analysisAspects: videoAnalysisAspectList().default([...ALL_VIDEO_ANALYSIS_ASPECTS]),
    searchStrategies: socialSearchStrategyList().default([...ALL_SOCIAL_SEARCH_STRATEGIES]),
    scheduleFrequency: z.enum(IntelScheduleFrequency).default(IntelScheduleFrequency.DAILY),
    scheduleTimes: scheduleTimeList().default([...INTEL_TOPIC_DEFAULT_SCHEDULE_TIMES]),
    scheduleWeekdays: scheduleWeekdayList().default([...INTEL_TOPIC_DEFAULT_SCHEDULE_WEEKDAYS]),
    collectNews: z.boolean().default(true),
    collectSocial: z.boolean().default(true),
  })
  .refine(body => body.keywords.length + body.hashtags.length >= 1, {
    message: NEED_KEYWORD_OR_HASHTAG,
    path: ['keywords'],
  })
  .superRefine((body, ctx) => {
    const error = topicScheduleError(body)
    if (error) ctx.addIssue({ code: 'custom', message: error, path: ['scheduleTimes'] })
  })
export type CreateIntelTopicRequest = z.infer<typeof CreateIntelTopicRequestSchema>

/** 修改行业采集配置，只更新传入的字段；合并后仍需至少一个关键词或 Hashtag、定时设置完整，由服务端校验 */
export const UpdateIntelTopicRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(INTEL_TOPIC_MAX_NAME_LENGTH),
    keywords: keywordList(INTEL_TOPIC_MAX_KEYWORDS),
    hashtags: hashtagList(INTEL_TOPIC_MAX_HASHTAGS),
    placements: placementList(),
    market: z.enum(PublishMarket),
    language: z.enum(OutputLanguage).nullable(),
    enabled: z.boolean(),
    analysisAspects: videoAnalysisAspectList(),
    searchStrategies: socialSearchStrategyList(),
    scheduleFrequency: z.enum(IntelScheduleFrequency),
    scheduleTimes: scheduleTimeList(),
    scheduleWeekdays: scheduleWeekdayList(),
    collectNews: z.boolean(),
    collectSocial: z.boolean(),
  })
  .partial()
  .refine(body => Object.keys(body).length > 0, '至少修改一个字段')
export type UpdateIntelTopicRequest = z.infer<typeof UpdateIntelTopicRequestSchema>

export const IntelTopicListQuerySchema = PaginationQuerySchema.extend({
  enabled: z.stringbool().optional(),
})
export type IntelTopicListQuery = z.infer<typeof IntelTopicListQuerySchema>

/** 关联某个行业采集配置的历史数据数量，删除前提示用户；删除后这些记录保留 */
export const IntelTopicUsageSchema = z.object({
  collectionCount: z.number().int().min(0),
  newsItemCount: z.number().int().min(0),
  socialVideoCount: z.number().int().min(0),
  personaCount: z.number().int().min(0),
})
export type IntelTopicUsage = z.infer<typeof IntelTopicUsageSchema>

/** 播放与互动数据，页面上拿不到的为 null */
const SocialVideoMetricsSchema = z.object({
  views: z.number().int().min(0).nullable(),
  likes: z.number().int().min(0).nullable(),
  comments: z.number().int().min(0).nullable(),
  shares: z.number().int().min(0).nullable(),
})
export type SocialVideoMetrics = z.infer<typeof SocialVideoMetricsSchema>

/** 爆款内容；同一链接只保存一条，再次采集到时更新数据与最近采集时间 */
export const SocialVideoSchema = z
  .object({
    id: z.uuid(),
    /** 采集时关联的行业采集配置，手动输入关键词采集为 null */
    topicId: z.uuid().nullable(),
    topicName: z.string().nullable(),
    platform: z.enum(SocialPlatform),
    placement: z.enum(SocialPlacement),
    market: z.enum(PublishMarket),
    language: z.enum(OutputLanguage).nullable(),
    url: z.url(),
    accountName: z.string(),
    accountUrl: z.url().nullable(),
    title: z.string(),
    description: z.string(),
    publishedAt: z.iso.datetime().nullable(),
    /** 时长（秒），图文帖或拿不到时为 null */
    durationSec: z.number().int().min(0).nullable(),
    /** 开场钩子摘要：前几秒或首图如何抓住注意力 */
    hookSummary: z.string().max(SOCIAL_HOOK_MAX_LENGTH),
    /** 原帖使用的 Hashtag */
    hashtags: z.array(z.string()).max(SOCIAL_MAX_HASHTAGS),
    /** Agent 归纳的中文内容标签 */
    contentTags: z
      .array(z.string().min(1).max(SOCIAL_CONTENT_TAG_MAX_LENGTH))
      .min(SOCIAL_CONTENT_TAGS_MIN)
      .max(SOCIAL_CONTENT_TAGS_MAX),
    metrics: SocialVideoMetricsSchema,
    sampleComments: z.array(z.string()).max(SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS),
    /** Agent 对内容为什么爆的判断 */
    popularityReason: z.string(),
    /** 数据依据：打开页面核对，或搜索结果中的页面摘录 */
    dataSource: z.enum(SocialVideoSource),
    firstCollectionId: z.uuid(),
    lastCollectionId: z.uuid(),
    firstSeenAt: z.iso.datetime(),
    lastSeenAt: z.iso.datetime(),
  })
  .refine(video => video.platform === SOCIAL_PLACEMENT_PLATFORM[video.placement], {
    message: '版位不属于该平台',
    path: ['placement'],
  })
export type SocialVideo = z.infer<typeof SocialVideoSchema>

export const SocialVideoListQuerySchema = PaginationQuerySchema.extend({
  placement: z.enum(SocialPlacement).optional(),
  platform: z.enum(SocialPlatform).optional(),
  topicId: z.uuid().optional(),
  /** 匹配内容标签或原帖 Hashtag */
  tag: z.string().trim().min(1).max(50).optional(),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).optional(),
  /** 只看某个采集批次采集到的内容 */
  collectionId: z.uuid().optional(),
  /** 只看该时间之后发布（未知发布时间时按最近采集时间）的内容 */
  since: z.iso.datetime().optional(),
  sort: z.enum(SocialVideoSort).default(SocialVideoSort.RECENT),
})
export type SocialVideoListQuery = z.infer<typeof SocialVideoListQuerySchema>

/** 手动发起一次爆款内容采集；请求中的取值原样使用，topicId 只用于把批次关联到行业采集配置；analysisAspects、searchStrategies 不传时取配置的取值，没有配置时全部启用 */
export const CreateSocialCollectionRequestSchema = z
  .object({
    topicId: z.uuid().nullable().default(null),
    /** 企业画像 id，省略时沿用当前工作空间 */
    profileId: z.uuid().nullable().default(null),
    keywords: keywordList(INTEL_MAX_KEYWORDS).default([]),
    hashtags: hashtagList(INTEL_TOPIC_MAX_HASHTAGS).default([]),
    placements: placementList().default([...ALL_SOCIAL_PLACEMENTS]),
    market: marketField(),
    language: languageField(),
    analysisAspects: videoAnalysisAspectList().nullable().default(null),
    searchStrategies: socialSearchStrategyList().nullable().default(null),
  })
  .refine(body => body.keywords.length + body.hashtags.length >= 1, {
    message: NEED_KEYWORD_OR_HASHTAG,
    path: ['keywords'],
  })
export type CreateSocialCollectionRequest = z.infer<typeof CreateSocialCollectionRequestSchema>

/** 画像或总结依据的内容，必须是本次提供给 Agent 的已采集内容 */
const PersonaEvidenceSchema = z.object({
  url: z.url(),
  note: z.string().min(1).max(300),
})

/** Agent 从评论与互动推断的用户画像，所有结论均为推断而非平台统计数据 */
export const AudiencePersonaProfileSchema = z.object({
  summary: z.string().min(1).max(1000),
  /** 年龄段，如 18–34 岁；无法判断时写明 */
  ageRange: z.string().min(1).max(50),
  /** 性别倾向，如女性略多；无法判断时写明 */
  genderSkew: z.string().min(1).max(100),
  regions: z.array(z.string().min(1).max(50)).max(10),
  languages: z.array(z.string().min(1).max(30)).max(10),
  interests: z.array(z.string().min(1).max(100)).max(15),
  painPoints: z.array(z.string().min(1).max(200)).max(10),
  contentPreferences: z.array(z.string().min(1).max(200)).max(10),
  /** 偏好的开场钩子 */
  hookPatterns: z.array(z.string().min(1).max(200)).max(10),
  /** 节奏与形式偏好 */
  pacingPreferences: z.array(z.string().min(1).max(200)).max(10),
  /** 适合的沟通语气 */
  tone: z.string().min(1).max(200),
  confidence: z.enum(PersonaConfidence),
  evidence: z.array(PersonaEvidenceSchema).min(1).max(10),
  /** 推断的局限与偏差 */
  caveats: z.array(z.string().min(1).max(300)).max(5),
})
export type AudiencePersonaProfile = z.infer<typeof AudiencePersonaProfileSchema>

/** 用户画像：每个行业采集配置 × 版位 × 市场 × 语言按版本保存，重新生成产生新版本 */
export const AudiencePersonaSchema = z.object({
  id: z.uuid(),
  topicId: z.uuid().nullable(),
  topicName: z.string().nullable(),
  placement: z.enum(SocialPlacement),
  platform: z.enum(SocialPlatform),
  market: z.enum(PublishMarket),
  language: z.enum(OutputLanguage).nullable(),
  version: z.number().int().min(1),
  status: z.enum(AudiencePersonaStatus),
  profile: AudiencePersonaProfileSchema.nullable(),
  error: z.string().nullable(),
  engine: z.string().nullable(),
  /** 触发生成的爆款内容采集批次，手动重新生成为 null */
  collectionId: z.uuid().nullable(),
  /** 作为依据提供给 Agent 的内容数 */
  videoCount: z.number().int().min(0),
  /** 提交入库审批后的候选 id */
  candidateId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type AudiencePersona = z.infer<typeof AudiencePersonaSchema>

export const AudiencePersonaListQuerySchema = PaginationQuerySchema.extend({
  topicId: z.uuid().optional(),
  placement: z.enum(SocialPlacement).optional(),
  platform: z.enum(SocialPlatform).optional(),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).optional(),
  /** 默认只返回每个行业采集配置 × 版位 × 市场 × 语言的最新版本；false 返回全部历史版本 */
  latest: z.stringbool().default(true),
})
export type AudiencePersonaListQuery = z.infer<typeof AudiencePersonaListQuerySchema>

/** 按该版位（及行业采集配置、市场、语言）已采集的内容重新生成一个画像版本 */
export const CreateAudiencePersonaRequestSchema = z.object({
  topicId: z.uuid().nullable().default(null),
  placement: z.enum(SocialPlacement),
  market: marketField(),
  language: languageField(),
})
export type CreateAudiencePersonaRequest = z.infer<typeof CreateAudiencePersonaRequestSchema>

const shortTextList = (max: number, maxLength = 200) =>
  z.array(z.string().min(1).max(maxLength)).max(max)

/** 一个采集批次的爆款规律总结；topContentTags 由服务端按内容标签统计，不由 Agent 生成 */
export const SocialTrendSummarySchema = z.object({
  summary: z.string().min(1).max(1000),
  /** 爆款选题方向 */
  topicDirections: shortTextList(10).min(1),
  /** 前 3 秒钩子规律 */
  hookPatterns: shortTextList(10).min(1),
  /** 出现次数最多的内容标签 */
  topContentTags: z
    .array(
      z.object({
        tag: z.string().min(1).max(SOCIAL_CONTENT_TAG_MAX_LENGTH),
        count: z.number().int().min(1),
      }),
    )
    .max(20),
  /** 文案与 Hashtag 组合建议 */
  copywritingTips: shortTextList(10),
  hashtagSuggestions: shortTextList(15, INTEL_MAX_HASHTAG_LENGTH),
  /** 发布时间规律 */
  postingTimeObservations: shortTextList(5),
  /** 各版位的差异说明 */
  placementNotes: z
    .array(z.object({ placement: z.enum(SocialPlacement), note: z.string().min(1).max(300) }))
    .max(ALL_SOCIAL_PLACEMENTS.length),
  evidence: z.array(PersonaEvidenceSchema).min(1).max(10),
  /** 总结的局限与偏差 */
  caveats: shortTextList(5, 300),
  confidence: z.enum(PersonaConfidence),
})
export type SocialTrendSummary = z.infer<typeof SocialTrendSummarySchema>

/** Agent 返回的爆款规律总结，不含服务端统计的 topContentTags */
export const SocialTrendSummaryAgentSchema = SocialTrendSummarySchema.omit({ topContentTags: true })

/** 定时采集的状态；执行时间由各行业采集配置设置 */
export const IntelScheduleSchema = z.object({
  /** 定时采集总开关（INTEL_SCHEDULE_ENABLED） */
  enabled: z.boolean(),
  /** 各配置执行时刻所用的时区（INTEL_SCHEDULE_TZ） */
  timezone: z.string(),
  /** 所有参与定时的配置中最早的下一次执行时间 */
  nextRunAt: z.iso.datetime().nullable(),
  /** 最近一次定时采集批次的创建时间 */
  lastRunAt: z.iso.datetime().nullable(),
  /** 参与定时采集的配置数：已启用且不是仅手动 */
  scheduledTopicCount: z.number().int().min(0),
})
export type IntelSchedule = z.infer<typeof IntelScheduleSchema>
