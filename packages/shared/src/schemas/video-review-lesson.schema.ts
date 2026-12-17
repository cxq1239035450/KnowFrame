/**
 * @file 审核经验 schema
 * @description 生成前审核建议处理状态（按审核完成时间区分轮次，只保存已处理与忽略）的读写结构，以及审核经验整理记录、经验条目、整理概况与列表查询的结构；经验条目提交入库审批后才会用于写脚本。
 */
import { z } from 'zod'
import {
  VIDEO_REVIEW_LESSON_MAX_LESSONS,
  VIDEO_REVIEW_LESSON_RULE_MAX,
  VIDEO_REVIEW_SUGGESTION_KEY_PATTERN,
} from '../constants/video-review-lesson.constants'
import {
  VideoReviewLessonGroup,
  VideoReviewLessonRunStatus,
  VideoReviewLessonTrigger,
  VideoReviewSuggestionStatus,
} from '../enums/video-review-lesson.enum'
import { PaginationQuerySchema, pageResultSchema } from './common.schema'

/** 一轮生成前审核中各条建议的处理状态；未记录的建议视为待处理 */
export const VideoReviewSuggestionStatesSchema = z.object({
  /** 对应评分表的审核完成时间；与当前评分表不一致时这份状态已过期 */
  reviewedAt: z.iso.datetime(),
  statuses: z.record(
    z.string().regex(VIDEO_REVIEW_SUGGESTION_KEY_PATTERN),
    z.enum([VideoReviewSuggestionStatus.DONE, VideoReviewSuggestionStatus.IGNORED]),
  ),
})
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
