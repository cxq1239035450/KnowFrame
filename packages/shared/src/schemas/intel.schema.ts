/**
 * @file 情报 schema
 * @description 定义情报资料及其溯源信息（来源、采集时间、发布时间、内容哈希、市场、语言、关联的行业采集配置），以及采集批次（热点资讯或爆款内容、触发方式（手动或每日定时）、采集方式、关键词 / Hashtag / 版位、新内容自动拆解的补充维度、爆款内容检索策略、bot 评分表、爆款规律总结及其状态、提交入库审批的数量）与手动采集热点资讯的请求。
 */
import { z } from 'zod'
import { INTEL_MAX_KEYWORD_LENGTH, INTEL_MAX_KEYWORDS } from '../constants/intel.constants'
import {
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelCollector,
  IntelSourceType,
  IntelTrigger,
  SocialPlacement,
  SocialSearchStrategy,
  TrendSummaryStatus,
} from '../enums/intel.enum'
import { VideoAnalysisAspect } from '../enums/video-analysis.enum'
import { OutputLanguage, PublishMarket } from '../enums/video-studio.enum'
import { BotReviewSchema } from './bot-review.schema'
import { PaginationQuerySchema } from './common.schema'
import { SocialTrendSummarySchema } from './intel-social.schema'

/** 溯源信息，每条情报资料都必须携带 */
export const ProvenanceSchema = z.object({
  sourceType: z.enum(IntelSourceType),
  sourceUrl: z.url(),
  sourceName: z.string().min(1).max(200),
  fetchedAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
  /** 资料面向的目标市场 */
  market: z.enum(PublishMarket).default(PublishMarket.GLOBAL),
  /** 资料语言，null 表示未限定 */
  language: z.enum(OutputLanguage).nullable().default(null),
  /** 采集时关联的行业采集配置 */
  topicId: z.uuid().nullable().default(null),
})
export type Provenance = z.infer<typeof ProvenanceSchema>

/** 情报资料 */
export const IntelItemSchema = z.object({
  id: z.uuid(),
  /** 首次采集到该资料的采集批次 */
  collectionId: z.uuid().nullable(),
  /** 采集时关联的行业采集配置 */
  topicId: z.uuid().nullable(),
  market: z.enum(PublishMarket),
  language: z.enum(OutputLanguage).nullable(),
  title: z.string(),
  content: z.string(),
  /** 内容哈希，用于去重 */
  contentHash: z.string(),
  provenance: ProvenanceSchema,
  createdAt: z.iso.datetime(),
})
export type IntelItem = z.infer<typeof IntelItemSchema>

/** 情报列表查询 */
export const IntelListQuerySchema = PaginationQuerySchema.extend({
  sourceType: z.enum(IntelSourceType).optional(),
  collectionId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).optional(),
  /** 在标题与正文中做包含匹配的关键词 */
  keyword: z.string().trim().min(1).max(100).optional(),
})
export type IntelListQuery = z.infer<typeof IntelListQuerySchema>

/** 采集批次：一次采集（定时或手动触发）及其 bot 校验结果 */
export const IntelCollectionSchema = z.object({
  id: z.uuid(),
  kind: z.enum(IntelCollectionKind),
  trigger: z.enum(IntelTrigger),
  /** 关联的行业采集配置；未关联时为 null */
  topicId: z.uuid().nullable(),
  /** 关联的行业采集配置名称 */
  topicName: z.string().nullable(),
  /** 所属工作空间的企业画像 id，历史数据允许为空 */
  profileId: z.uuid().nullable(),
  /** 热点资讯与爆款内容的检索关键词 */
  keywords: z.array(z.string()),
  /** 爆款内容的检索 Hashtag；热点资讯为空 */
  hashtags: z.array(z.string()),
  /** 热点资讯的来源类型（新批次只有行业动态）；爆款内容为空 */
  sourceTypes: z.array(z.enum(IntelSourceType)),
  /** 爆款内容覆盖的版位；热点资讯为空 */
  placements: z.array(z.enum(SocialPlacement)),
  /** 爆款内容新内容自动拆解时分析的补充维度；热点资讯为空 */
  analysisAspects: z.array(z.enum(VideoAnalysisAspect)),
  /** 爆款内容采集使用的检索策略；热点资讯为空 */
  searchStrategies: z.array(z.enum(SocialSearchStrategy)),
  market: z.enum(PublishMarket),
  language: z.enum(OutputLanguage).nullable(),
  collector: z.enum(IntelCollector),
  /** 实际执行采集的引擎，如 agy、codex、firecrawl */
  engine: z.string().nullable(),
  status: z.enum(IntelCollectionStatus),
  error: z.string().nullable(),
  /** 管线处理后的资料数（爆款内容为本次采集到的内容数） */
  itemCount: z.number().int().min(0),
  /** 其中首次采集到的资料数（爆款内容为新内容数） */
  newItemCount: z.number().int().min(0),
  review: BotReviewSchema,
  /** 提交入库审批的候选数（爆款内容为提交的用户画像与爆款规律总结数） */
  candidateCount: z.number().int().min(0),
  /** 爆款内容采集后生成的用户画像数；热点资讯为 0 */
  personaCount: z.number().int().min(0),
  /** 爆款规律总结状态；热点资讯与没有内容的爆款内容批次为 none */
  summaryStatus: z.enum(TrendSummaryStatus),
  /** 当前一轮总结的队列任务仍在排队或执行；generating 但不在执行表示已中断，可以重新生成 */
  summaryRunning: z.boolean(),
  /** 爆款内容批次的爆款规律总结；热点资讯、尚未生成或生成失败时为 null */
  trendSummary: SocialTrendSummarySchema.nullable(),
  /** 爆款规律总结生成失败的原因 */
  summaryError: z.string().nullable(),
  /** 爆款规律总结提交入库审批后的候选 id */
  summaryCandidateId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type IntelCollection = z.infer<typeof IntelCollectionSchema>

/** 手动发起一次热点资讯采集（只采行业动态）；topicId 只用于把批次关联到行业采集配置，关键词等取值原样使用 */
export const CreateIntelCollectionRequestSchema = z.object({
  keywords: z
    .array(z.string().trim().min(1).max(INTEL_MAX_KEYWORD_LENGTH))
    .min(1)
    .max(INTEL_MAX_KEYWORDS)
    .transform(keywords => [...new Set(keywords)]),
  topicId: z.uuid().nullable().default(null),
  /** 企业画像 id，省略时沿用当前工作空间 */
  profileId: z.uuid().nullable().default(null),
  market: z.enum(PublishMarket).default(PublishMarket.GLOBAL),
  language: z.enum(OutputLanguage).nullable().default(null),
})
export type CreateIntelCollectionRequest = z.infer<typeof CreateIntelCollectionRequestSchema>

/** 采集批次列表查询 */
export const IntelCollectionListQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(IntelCollectionStatus).optional(),
  kind: z.enum(IntelCollectionKind).optional(),
  trigger: z.enum(IntelTrigger).optional(),
  topicId: z.uuid().optional(),
})
export type IntelCollectionListQuery = z.infer<typeof IntelCollectionListQuerySchema>
