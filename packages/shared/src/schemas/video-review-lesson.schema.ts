/**
 * @file 审核经验 schema
 * @description 生成前审核建议处理状态（按审核完成时间区分轮次，只保存已处理与忽略）的读写结构与建议键列表，审核经验整理记录、经验条目、整理概况与列表查询的结构，以及写脚本时采用的已审批经验（附知识条目引用）；经验条目提交入库审批后才会用于写脚本。
 */
import { z } from 'zod'
import {
  VIDEO_REVIEW_LESSON_MAX_LESSONS,
  VIDEO_REVIEW_LESSON_PROMPT_MAX,
  VIDEO_REVIEW_LESSON_RULE_MAX,
  VIDEO_REVIEW_SUGGESTION_KEY_PATTERN,
  VIDEO_REVIEW_SUGGESTION_KEYS_MAX,
} from '../constants/video-review-lesson.constants'
import {
  VideoReviewLessonGroup,
  VideoReviewLessonRunStatus,
  VideoReviewLessonTrigger,
  VideoReviewSuggestionStatus,
} from '../enums/video-review-lesson.enum'
import { PaginationQuerySchema, pageResultSchema } from './common.schema'
import { CitationSchema } from './knowledge.schema'

const SuggestionKeySchema = z.string().regex(VIDEO_REVIEW_SUGGESTION_KEY_PATTERN)

/** 一轮生成前审核中各条建议的处理状态；未记录的建议视为待处理 */
export const VideoReviewSuggestionStatesSchema = z.object({
  /** 对应评分表的审核完成时间；与当前评分表不一致时这份状态已过期 */
  reviewedAt: z.iso.datetime(),
  statuses: z.record(
    SuggestionKeySchema,
    z.enum([VideoReviewSuggestionStatus.DONE, VideoReviewSuggestionStatus.IGNORED]),
  ),
})

/** 一组不重复的建议键，例如定向优化时一并标为已处理的建议 */
export const VideoReviewSuggestionKeysSchema = z
  .array(SuggestionKeySchema)
  .min(1)
  .max(VIDEO_REVIEW_SUGGESTION_KEYS_MAX)
  .refine(keys => new Set(keys).size === keys.length, '审核建议不能重复')
export type VideoReviewSuggestionStates = z.infer<typeof VideoReviewSuggestionStatesSchema>

/** 整体替换当前一轮审核的建议处理状态 */
export const UpdateVideoReviewSuggestionsSchema = VideoReviewSuggestionStatesSchema
export type UpdateVideoReviewSuggestions = z.infer<typeof UpdateVideoReviewSuggestionsSchema>

/** Agent 归纳的一条审核经验 */
export const VideoReviewLessonSchema = z.object({
  title: z.string().min(1).max(40),
  /** 写稿时可直接执行的规则 */
  rule: z.string().min(1).max(VIDEO_REVIEW_LESSON_RULE_MAX),
  group: z.enum(VideoReviewLessonGroup),
  /** 本次整理中支撑这条经验的问题数 */
  occurrences: z.number().int().min(1),
})
export type VideoReviewLesson = z.infer<typeof VideoReviewLessonSchema>

/** 写脚本时采用的一条已审批审核经验：规则取自知识条目当前版本，引用用于溯源 */
export const VideoReviewLessonRefSchema = z.object({
  citation: CitationSchema,
  group: z.enum(VideoReviewLessonGroup),
  rule: z.string().min(1).max(VIDEO_REVIEW_LESSON_RULE_MAX),
})
export type VideoReviewLessonRef = z.infer<typeof VideoReviewLessonRefSchema>

/** 写脚本时采用的经验，按提示词中的 [L1]、[L2]… 顺序排列 */
export const VideoReviewLessonRefsSchema = z
  .array(VideoReviewLessonRefSchema)
  .max(VIDEO_REVIEW_LESSON_PROMPT_MAX)

export const VideoReviewLessonRunSchema = z.object({
  id: z.uuid(),
  trigger: z.enum(VideoReviewLessonTrigger),
  status: z.enum(VideoReviewLessonRunStatus),
  /** 统计截止时间：只整理此时间之前完成的审核 */
  cutoffAt: z.iso.datetime(),
  /** 交给 Agent 的问题数；任务开始前为 0 */
  issueCount: z.number().int().min(0),
  lessons: z.array(VideoReviewLessonSchema).max(VIDEO_REVIEW_LESSON_MAX_LESSONS),
  /** 已提交的入库候选 id，与 lessons 顺序无关 */
  candidateIds: z.array(z.uuid()),
  error: z.string().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
})
export type VideoReviewLessonRun = z.infer<typeof VideoReviewLessonRunSchema>

/** 审核经验整理概况：上次完成整理后新增的问题数与自动整理阈值 */
export const VideoReviewLessonOverviewSchema = z.object({
  rubricVersion: z.number().int().positive(),
  newIssueCount: z.number().int().min(0),
  threshold: z.number().int().positive(),
  minIssues: z.number().int().positive(),
  /** 最近一次整理（含进行中）；从未整理时为 null */
  latestRun: VideoReviewLessonRunSchema.nullable(),
})
export type VideoReviewLessonOverview = z.infer<typeof VideoReviewLessonOverviewSchema>

export const VideoReviewLessonRunQuerySchema = PaginationQuerySchema
export type VideoReviewLessonRunQuery = z.infer<typeof VideoReviewLessonRunQuerySchema>

export const VideoReviewLessonRunPageSchema = pageResultSchema(VideoReviewLessonRunSchema)
export type VideoReviewLessonRunPage = z.infer<typeof VideoReviewLessonRunPageSchema>
