/**
 * @file 视频工作室 schema
 * @description 定义短视频生成任务（素材与可选的行业 → 取已审批的行业版位画像、爆款规律并检索知识库写脚本、发布文案与推荐 Hashtag → bot 校验脚本 → 渲染）、创作依据、成片、5 维度评分与评分汇总的请求与响应结构；生成与渲染异步执行，客户端轮询生成任务状态。
 */
import { z } from 'zod'
import {
  RATING_DEFAULT_RATER_ID,
  RATING_MAX_COMMENT,
  RATING_MAX_RATER_ID,
  RATING_MAX_SCORE,
  RATING_MAX_TAG_LENGTH,
  RATING_MAX_TAGS,
  RATING_MIN_SCORE,
  RATING_SUMMARY_DEFAULT_LIMIT,
  RATING_SUMMARY_MAX_LIMIT,
  VIDEO_DEFAULT_ASPECT_RATIO,
  VIDEO_DEFAULT_DURATION_SEC,
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_MAX_CAPTION,
  VIDEO_MAX_CREATIVE_RATIONALE,
  VIDEO_MAX_CREATIVE_REFS,
  VIDEO_MAX_HASHTAGS,
  VIDEO_MAX_HOOK_PATTERN,
  VIDEO_MAX_INPUT_TEXT,
  VIDEO_MAX_NEGATIVE_PROMPT,
  VIDEO_MAX_PROMPT,
  VIDEO_MAX_PUBLISH_COPY,
  VIDEO_MAX_RENDER_META,
  VIDEO_MAX_REVISION_NOTE,
  VIDEO_MAX_SCRIPT,
  VIDEO_MAX_SHOT_VISUAL,
  VIDEO_MAX_SHOTS,
  VIDEO_MAX_TITLE,
} from '../constants/video-studio.constants'
import {
  DEFAULT_OUTPUT_LANGUAGE,
  DEFAULT_PUBLISH_MARKET,
  DEFAULT_PUBLISH_PLACEMENT,
} from '../constants/video-publish.constants'
import {
  OutputLanguage,
  PublishMarket,
  PublishPlacement,
  RatingCriterionKey,
  VideoAspectRatio,
  VideoGenerationStage,
  VideoGenerationStatus,
  VideoRenderSource,
} from '../enums/video-studio.enum'
import { BotReviewSchema } from './bot-review.schema'
import { PaginationQuerySchema } from './common.schema'
import { hashtagList } from './intel-social.schema'
import { CitationSchema } from './knowledge.schema'

/** multipart 表单中的空字符串视为未填写 */
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value

/** 脚本中的一段：按时间首尾相接覆盖整条视频 */
const VideoShotSchema = z.object({
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  visual: z.string().max(VIDEO_MAX_SHOT_VISUAL),
  caption: z.string().max(VIDEO_MAX_CAPTION),
})
export type VideoShot = z.infer<typeof VideoShotSchema>

/** 创作依据中的引用编号：P 行业版位画像，T 爆款规律总结，K 知识库资料 */
export const CREATIVE_REF_PATTERN = /^[PTK]\d{1,2}$/

/** 创作依据：脚本采用的开场钩子、创作思路，以及参考了哪些资料 */
export const VideoCreativeBasisSchema = z.object({
  hookPattern: z.string().max(VIDEO_MAX_HOOK_PATTERN),
  rationale: z.string().max(VIDEO_MAX_CREATIVE_RATIONALE),
  refs: z.array(z.string().regex(CREATIVE_REF_PATTERN)).max(VIDEO_MAX_CREATIVE_REFS),
})
export type VideoCreativeBasis = z.infer<typeof VideoCreativeBasisSchema>

/** 生成任务 */
export const VideoGenerationSchema = z.object({
  id: z.uuid(),
  status: z.enum(VideoGenerationStatus),
  failedStage: z.enum(VideoGenerationStage).nullable(),
  error: z.string().nullable(),
  inputText: z.string().nullable(),
  /** 参考图片地址，同时作为视频首帧；没有图片时为 null */
  imageUrl: z.string().nullable(),
  durationSec: z.number().int(),
  aspectRatio: z.enum(VideoAspectRatio),
  placement: z.enum(PublishPlacement),
  market: z.enum(PublishMarket),
  outputLanguage: z.enum(OutputLanguage),
  /** 关联的行业采集配置；为空时只按版位取通用画像与爆款规律 */
  topicId: z.uuid().nullable(),
  title: z.string().nullable(),
  imageDescription: z.string().nullable(),
  script: z.string().nullable(),
  shots: z.array(VideoShotSchema),
  videoPrompt: z.string().nullable(),
  negativePrompt: z.string().nullable(),
  scriptEngine: z.string().nullable(),
  renderEngine: z.string().nullable(),
  /** 发布到平台时填写的视频描述 */
  publishCopy: z.string().nullable(),
  /** 推荐 Hashtag，均为 #正文 格式 */
  hashtags: z.array(z.string()),
  /** 创作依据；旧任务或 Agent 未给出时为 null */
  creativeBasis: VideoCreativeBasisSchema.nullable(),
  /** 写脚本时从知识库检索并参考的资料，顺序对应编号 [K1]… */
  citations: z.array(CitationSchema),
  /** 写脚本时参考的行业版位画像 [P1]；没有已审批的画像时为 null */
  personaCitation: CitationSchema.nullable(),
  /** 写脚本时参考的爆款规律总结 [T1]；没有已审批的总结时为 null */
  trendCitation: CitationSchema.nullable(),
  /** bot 对当前脚本的校验与评分表 */
  scriptReview: BotReviewSchema,
  /** 最近一次渲染出的成片 */
  renderId: z.uuid().nullable(),
  videoUrl: z.string().nullable(),
  /** 已提交的脚本或渲染次数，用于生成幂等的队列 jobId */
  attempt: z.number().int().min(0),
  /** 由 bot 校验自动触发的脚本修订次数 */
  autoRevisionCount: z.number().int().min(0),
  /** 脚本或渲染正在队列中执行 */
  running: z.boolean(),
  /** 状态显示执行中，但队列中已没有对应任务（如服务重启），可以重新提交 */
  interrupted: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type VideoGeneration = z.infer<typeof VideoGenerationSchema>

/** 新建生成任务（multipart 表单字段；参考图片作为文件字段 image 上传，文案与图片至少提供一项） */
export const CreateVideoGenerationRequestSchema = z.object({
  inputText: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_INPUT_TEXT).optional()),
  durationSec: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int()
      .min(VIDEO_DURATION_MIN_SEC)
      .max(VIDEO_DURATION_MAX_SEC)
      .default(VIDEO_DEFAULT_DURATION_SEC),
  ),
  aspectRatio: z.preprocess(
    emptyToUndefined,
    z.enum(VideoAspectRatio).default(VIDEO_DEFAULT_ASPECT_RATIO),
  ),
  placement: z.preprocess(
    emptyToUndefined,
    z.enum(PublishPlacement).default(DEFAULT_PUBLISH_PLACEMENT),
  ),
  market: z.preprocess(emptyToUndefined, z.enum(PublishMarket).default(DEFAULT_PUBLISH_MARKET)),
  outputLanguage: z.preprocess(
    emptyToUndefined,
    z.enum(OutputLanguage).default(DEFAULT_OUTPUT_LANGUAGE),
  ),
  /** 行业采集配置 id；不存在时不报错，只是取不到该行业的画像与爆款规律 */
  topicId: z.preprocess(emptyToUndefined, z.uuid().optional()),
})
export type CreateVideoGenerationRequest = z.infer<typeof CreateVideoGenerationRequestSchema>

/** 重新生成脚本 */
export const RegenerateVideoScriptRequestSchema = z.object({
  revisionNote: z.string().trim().max(VIDEO_MAX_REVISION_NOTE).optional(),
})
export type RegenerateVideoScriptRequest = z.infer<typeof RegenerateVideoScriptRequestSchema>

/** 渲染视频；可同时提交对脚本的修改，未提供的字段沿用当前脚本 */
export const RenderVideoRequestSchema = z.object({
  title: z.string().trim().min(1).max(VIDEO_MAX_TITLE).optional(),
  script: z.string().trim().min(1).max(VIDEO_MAX_SCRIPT).optional(),
  shots: z.array(VideoShotSchema).min(1).max(VIDEO_MAX_SHOTS).optional(),
  videoPrompt: z.string().trim().min(1).max(VIDEO_MAX_PROMPT).optional(),
  negativePrompt: z.string().trim().max(VIDEO_MAX_NEGATIVE_PROMPT).optional(),
})
export type RenderVideoRequest = z.infer<typeof RenderVideoRequestSchema>

/** 修改发布文案与推荐 Hashtag；不影响脚本与成片，未提供的字段保持不变 */
export const UpdateVideoPublishCopyRequestSchema = z
  .object({
    publishCopy: z.string().trim().max(VIDEO_MAX_PUBLISH_COPY).optional(),
    hashtags: hashtagList(VIDEO_MAX_HASHTAGS).optional(),
  })
  .refine(value => value.publishCopy !== undefined || value.hashtags !== undefined, {
    message: '至少修改发布文案或 Hashtag 中的一项',
  })
export type UpdateVideoPublishCopyRequest = z.infer<typeof UpdateVideoPublishCopyRequestSchema>

/** 成片 */
export const VideoRenderSchema = z.object({
  id: z.uuid(),
  source: z.enum(VideoRenderSource),
  generationId: z.uuid().nullable(),
  title: z.string().nullable(),
  topic: z.string().nullable(),
  contentType: z.string(),
  bytes: z.number().int().min(0),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  renderEngine: z.string().nullable(),
  mediaUrl: z.string(),
  ratingCount: z.number().int().min(0),
  lastRatedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
})
export type VideoRender = z.infer<typeof VideoRenderSchema>

/** 上传成片（multipart 表单字段；视频作为文件字段 file 上传，相同内容只登记一次） */
export const UploadVideoRenderRequestSchema = z.object({
  title: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_RENDER_META).optional()),
  topic: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_RENDER_META).optional()),
})
export type UploadVideoRenderRequest = z.infer<typeof UploadVideoRenderRequestSchema>

/** 上传结果；created=false 表示相同内容的成片已存在 */
export const UploadVideoRenderResultSchema = z.object({
  render: VideoRenderSchema,
  created: z.boolean(),
})
export type UploadVideoRenderResult = z.infer<typeof UploadVideoRenderResultSchema>

const scoreSchema = z.number().int().min(RATING_MIN_SCORE).max(RATING_MAX_SCORE)

/** 5 个维度的评分，每项 1–5 的整数 */
const VideoRatingScoresSchema = z.strictObject({
  [RatingCriterionKey.HOOK]: scoreSchema,
  [RatingCriterionKey.SCRIPT]: scoreSchema,
  [RatingCriterionKey.VISUAL]: scoreSchema,
  [RatingCriterionKey.AUDIO]: scoreSchema,
  [RatingCriterionKey.PACING]: scoreSchema,
})
export type VideoRatingScores = z.infer<typeof VideoRatingScoresSchema>

/** 提交评分；同一评分人对同一成片只保留一条，再次提交会覆盖 */
export const UpsertVideoRatingRequestSchema = z.object({
  renderId: z.uuid(),
  scores: VideoRatingScoresSchema,
  tags: z
    .array(z.string().trim().max(RATING_MAX_TAG_LENGTH))
    .default([])
    .transform(tags => [...new Set(tags.filter(Boolean))])
    .pipe(z.array(z.string()).max(RATING_MAX_TAGS)),
  comment: z
    .string()
    .trim()
    .max(RATING_MAX_COMMENT)
    .optional()
    .transform(v => v || undefined),
  raterId: z.string().trim().min(1).max(RATING_MAX_RATER_ID).default(RATING_DEFAULT_RATER_ID),
})
export type UpsertVideoRatingRequest = z.infer<typeof UpsertVideoRatingRequestSchema>

/** 评分记录 */
export const VideoRatingSchema = z.object({
  id: z.uuid(),
  renderId: z.uuid(),
  raterId: z.string(),
  scores: VideoRatingScoresSchema,
  tags: z.array(z.string()),
  comment: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type VideoRating = z.infer<typeof VideoRatingSchema>

/** 提交评分结果；created=false 表示覆盖了该评分人已有的评分 */
export const UpsertVideoRatingResultSchema = z.object({
  rating: VideoRatingSchema,
  created: z.boolean(),
})
export type UpsertVideoRatingResult = z.infer<typeof UpsertVideoRatingResultSchema>

/** 评分列表查询 */
export const VideoRatingListQuerySchema = PaginationQuerySchema.extend({
  renderId: z.uuid().optional(),
  raterId: z.string().trim().min(1).max(RATING_MAX_RATER_ID).optional(),
})
export type VideoRatingListQuery = z.infer<typeof VideoRatingListQuerySchema>

/** 评分汇总查询：按成片和/或时间范围（按评分创建时间）过滤 */
export const VideoRatingSummaryQuerySchema = z
  .object({
    renderId: z.uuid().optional(),
    since: z.iso.datetime({ offset: true }).optional(),
    until: z.iso.datetime({ offset: true }).optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(RATING_SUMMARY_MAX_LIMIT)
      .default(RATING_SUMMARY_DEFAULT_LIMIT),
  })
  .refine(q => !q.since || !q.until || Date.parse(q.since) <= Date.parse(q.until), {
    message: 'since 不能晚于 until',
    path: ['since'],
  })
export type VideoRatingSummaryQuery = z.infer<typeof VideoRatingSummaryQuerySchema>

const criterionHighlightSchema = z.object({
  key: z.enum(RatingCriterionKey),
  label: z.string(),
  average: z.number(),
})

/** 评分汇总：各维度均分与分布、最强与最弱维度、高频标签、近期评语 */
export const VideoRatingSummarySchema = z.object({
  render: z
    .object({ id: z.uuid(), title: z.string().nullable(), topic: z.string().nullable() })
    .nullable(),
  count: z.number().int().min(0),
  criteria: z.array(
    z.object({
      key: z.enum(RatingCriterionKey),
      label: z.string(),
      count: z.number().int().min(0),
      average: z.number().nullable(),
      /** 1–5 分各自的评分次数 */
      distribution: z.record(z.enum(['1', '2', '3', '4', '5']), z.number().int().min(0)),
    }),
  ),
  weakest: criterionHighlightSchema.nullable(),
  strongest: criterionHighlightSchema.nullable(),
  topTags: z.array(z.object({ tag: z.string(), count: z.number().int().min(1) })),
  recentComments: z.array(z.object({ comment: z.string(), createdAt: z.iso.datetime() })),
})
export type VideoRatingSummary = z.infer<typeof VideoRatingSummarySchema>

/** 视频工作室运行信息：当前使用的脚本与渲染引擎（由后端配置决定） */
export const VideoStudioMetaSchema = z.object({
  scriptEngine: z.object({ id: z.string(), label: z.string() }),
  renderEngine: z.object({ id: z.string(), label: z.string() }),
  /** 发布到社媒平台使用的适配器；mock 时不会真正发布，数据为模拟 */
  publisherEngine: z.object({ id: z.string(), label: z.string() }),
})
export type VideoStudioMeta = z.infer<typeof VideoStudioMetaSchema>
