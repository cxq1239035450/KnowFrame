/**
 * @file 视频发布 schema
 * @description 定义成片发布到社媒平台（一次可选多个投放位置，每个投放位置一条发布记录）、发布记录与平台数据、数据汇总、单条数据趋势与手动同步数据的请求与响应结构；发布异步执行，客户端轮询发布记录状态。
 */
import { z } from 'zod'
import { VIDEO_PUBLICATION_SYNC_MAX_IDS } from '../constants/video-publication.constants'
import { VIDEO_MAX_HASHTAGS, VIDEO_MAX_PUBLISH_COPY } from '../constants/video-studio.constants'
import { VideoPublicationSort, VideoPublicationStatus } from '../enums/video-publication.enum'
import { PublishMarket, PublishPlacement, PublishPlatform } from '../enums/video-studio.enum'
import { PaginationQuerySchema } from './common.schema'
import { hashtagList } from './intel-social.schema'

/** 平台返回的视频数据；互动率由服务端按（点赞 + 评论 + 分享 + 收藏）/ 播放计算 */
export const VideoPublicationMetricsSchema = z.object({
  views: z.number().int().min(0),
  likes: z.number().int().min(0),
  comments: z.number().int().min(0),
  shares: z.number().int().min(0),
  saves: z.number().int().min(0),
  /** 因该视频新增的粉丝数 */
  followersGained: z.number().int().min(0),
  /** 平均观看时长（秒） */
  avgWatchSec: z.number().min(0),
  /** 完播率，0–1 */
  completionRate: z.number().min(0).max(1),
  /** 互动率，播放为 0 时为 0 */
  engagementRate: z.number().min(0),
})
export type VideoPublicationMetrics = z.infer<typeof VideoPublicationMetricsSchema>

/** 一条发布记录：一个成片发布到一个投放位置 */
export const VideoPublicationSchema = z.object({
  id: z.uuid(),
  renderId: z.uuid(),
  /** 成片对应的生成任务；上传的成片为 null */
  generationId: z.uuid().nullable(),
  title: z.string().nullable(),
  platform: z.enum(PublishPlatform),
  placement: z.enum(PublishPlacement),
  market: z.enum(PublishMarket),
  caption: z.string(),
  hashtags: z.array(z.string()),
  status: z.enum(VideoPublicationStatus),
  error: z.string().nullable(),
  /** 执行发布的适配器，如 mock */
  publisherEngine: z.string().nullable(),
  /** 平台上的视频 id 与链接，发布成功后才有 */
  externalId: z.string().nullable(),
  externalUrl: z.url().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  /** 最近一次同步到的数据；还没同步过为 null */
  metrics: VideoPublicationMetricsSchema.nullable(),
  metricsUpdatedAt: z.iso.datetime().nullable(),
  /** 已提交的发布次数，用于生成幂等的队列 jobId */
  attempt: z.number().int().min(0),
  /** 发布任务正在队列中排队或执行 */
  running: z.boolean(),
  /** 状态为发布中，但队列中已没有对应任务（如服务重启），可以重新发布 */
  interrupted: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type VideoPublication = z.infer<typeof VideoPublicationSchema>

/** 发布一个成片；caption / hashtags 不传时使用生成任务的发布文案与推荐 Hashtag */
export const CreateVideoPublicationsRequestSchema = z.object({
  renderId: z.uuid(),
  placements: z
    .array(z.enum(PublishPlacement))
    .min(1, '至少选择一个投放位置')
    .max(Object.keys(PublishPlacement).length)
    .transform(placements => [...new Set(placements)]),
  caption: z.string().trim().max(VIDEO_MAX_PUBLISH_COPY).optional(),
  hashtags: hashtagList(VIDEO_MAX_HASHTAGS).optional(),
})
export type CreateVideoPublicationsRequest = z.infer<typeof CreateVideoPublicationsRequestSchema>

/** 发布结果：submitted 为本次提交（含失败后重新发布）的投放位置，existing 为已发布或发布中、保持不变的投放位置 */
export const CreateVideoPublicationsResultSchema = z.object({
  items: z.array(VideoPublicationSchema),
  submitted: z.array(z.enum(PublishPlacement)),
  existing: z.array(z.enum(PublishPlacement)),
})
export type CreateVideoPublicationsResult = z.infer<typeof CreateVideoPublicationsResultSchema>

const publicationFilters = {
  platform: z.enum(PublishPlatform).optional(),
  placement: z.enum(PublishPlacement).optional(),
  status: z.enum(VideoPublicationStatus).optional(),
  renderId: z.uuid().optional(),
}

const parseRenderIds = (value: unknown): unknown => {
  if (typeof value === 'string') {
    const ids = value
      .split(',')
      .map(id => id.trim())
      .filter(Boolean)
    return ids.length ? ids : undefined
  }
  return value
}

export const VideoPublicationListQuerySchema = PaginationQuerySchema.extend({
  ...publicationFilters,
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  /** 成片列表批量读取当前页多个成片的发布状态，避免逐行请求 */
  renderIds: z.preprocess(parseRenderIds, z.array(z.uuid()).min(1).max(50).optional()),
  sort: z.enum(VideoPublicationSort).default(VideoPublicationSort.RECENT),
})
export type VideoPublicationListQuery = z.infer<typeof VideoPublicationListQuerySchema>

export const VideoPublicationStatsQuerySchema = z.object(publicationFilters)
export type VideoPublicationStatsQuery = z.infer<typeof VideoPublicationStatsQuerySchema>

/** 发布数据汇总；数据只统计已同步过数据的已发布记录 */
export const VideoPublicationStatsSchema = z.object({
  total: z.number().int().min(0),
  published: z.number().int().min(0),
  publishing: z.number().int().min(0),
  failed: z.number().int().min(0),
  views: z.number().int().min(0),
  likes: z.number().int().min(0),
  comments: z.number().int().min(0),
  shares: z.number().int().min(0),
  saves: z.number().int().min(0),
  followersGained: z.number().int().min(0),
  /** 总互动 / 总播放 */
  engagementRate: z.number().min(0),
  /** 按播放加权的平均完播率；没有数据为 null */
  completionRate: z.number().min(0).max(1).nullable(),
})
export type VideoPublicationStats = z.infer<typeof VideoPublicationStatsSchema>

const VideoPublicationMetricPointSchema = z.object({
  capturedAt: z.iso.datetime(),
  metrics: VideoPublicationMetricsSchema,
})
export type VideoPublicationMetricPoint = z.infer<typeof VideoPublicationMetricPointSchema>

/** 单条发布的数据趋势：每次同步记录一个点，按时间正序 */
export const VideoPublicationTrendSchema = z.object({
  publicationId: z.uuid(),
  points: z.array(VideoPublicationMetricPointSchema),
})
export type VideoPublicationTrend = z.infer<typeof VideoPublicationTrendSchema>

/** 手动同步数据：不传 ids 时同步全部已发布记录；staleOnly 只同步超过一定时间没更新的 */
export const SyncVideoPublicationMetricsRequestSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(VIDEO_PUBLICATION_SYNC_MAX_IDS).optional(),
  staleOnly: z.boolean().default(false),
})
export type SyncVideoPublicationMetricsRequest = z.infer<
  typeof SyncVideoPublicationMetricsRequestSchema
>

export const SyncVideoPublicationMetricsResultSchema = z.object({
  synced: z.number().int().min(0),
  failed: z.number().int().min(0),
})
export type SyncVideoPublicationMetricsResult = z.infer<
  typeof SyncVideoPublicationMetricsResultSchema
>
